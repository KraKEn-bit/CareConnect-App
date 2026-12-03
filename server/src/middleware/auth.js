const jwt = require('jsonwebtoken');
const { httpError } = require('../errors');

/**
 * Verify the Bearer JWT and optionally enforce allowed user roles.
 * Attaches `{ id, role, name }` to `req.user`.
 * @param {...string} roles
 * @returns {Function}
 */
function requireAuth(...roles) {
  return (req, res, next) => {
    const header = req.headers.authorization || '';
    const match = /^Bearer\s+(\S+)$/i.exec(header);
    if (!match) {
      return next(httpError(401, 'Authentication required'));
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      return next(new Error('JWT_SECRET is not configured'));
    }

    let payload;
    try {
      payload = jwt.verify(match[1], secret);
    } catch {
      return next(httpError(401, 'Invalid or expired token'));
    }

    if (!payload || !payload.id || !payload.role) {
      return next(httpError(401, 'Invalid or expired token'));
    }

    req.user = {
      id: Number(payload.id),
      role: payload.role,
      name: payload.name,
    };

    if (roles.length > 0 && !roles.includes(req.user.role)) {
      return next(httpError(403, 'Forbidden'));
    }

    return next();
  };
}

module.exports = { requireAuth };
