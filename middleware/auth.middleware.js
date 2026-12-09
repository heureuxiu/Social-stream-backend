const admin = require('../config/firebase');
const User = require('../models/User.model');

/**
 * Middleware to verify Firebase token and attach user to request
 */
const verifyToken = async (req, res, next) => {
  try {
    // Get token from Authorization header
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'No token provided. Please include Bearer token in Authorization header.'
      });
    }

    const token = authHeader.split('Bearer ')[1];

    // Verify the Firebase token
    const decodedToken = await admin.auth().verifyIdToken(token);
    
    // Get or create user in MongoDB
    let user = await User.findOne({ firebaseUid: decodedToken.uid });
    
    if (!user) {
      // Create new user if doesn't exist
      try {
        user = await User.create({
          firebaseUid: decodedToken.uid,
          email: decodedToken.email,
          displayName: decodedToken.name || decodedToken.email?.split('@')[0],
          photoURL: decodedToken.picture || null
        });
        console.log(`✅ New user created: ${user.email}`);
      } catch (createError) {
        if (createError.code !== 11000) throw createError;
        // Duplicate key: the app sends several requests at once on first login,
        // so another request may have just created this user. Use that one.
        user = await User.findOne({ firebaseUid: decodedToken.uid });
        if (!user && decodedToken.email) {
          // Same email with an old Firebase account (deleted and signed up again): link it.
          user = await User.findOneAndUpdate(
            { email: decodedToken.email.toLowerCase() },
            { firebaseUid: decodedToken.uid },
            { new: true }
          );
        }
        if (!user) throw createError;
      }
    }

    // Attach user to request
    req.user = user;
    req.firebaseUser = decodedToken;
    
    next();
  } catch (error) {
    console.error('❌ Token verification error:', error.message);
    
    if (error.code === 'auth/id-token-expired') {
      return res.status(401).json({
        success: false,
        message: 'Token expired. Please login again.'
      });
    }
    
    return res.status(401).json({
      success: false,
      message: 'Invalid token. Authentication failed.',
      error: error.message
    });
  }
};

/**
 * Optional auth middleware - doesn't fail if no token
 */
const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split('Bearer ')[1];
      const decodedToken = await admin.auth().verifyIdToken(token);
      
      const user = await User.findOne({ firebaseUid: decodedToken.uid });
      if (user) {
        req.user = user;
        req.firebaseUser = decodedToken;
      }
    }
    
    next();
  } catch (error) {
    // Continue without user if token invalid
    next();
  }
};

module.exports = {
  verifyToken,
  optionalAuth
};

