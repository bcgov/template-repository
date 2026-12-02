const { createRemoteJWKSet, jwtVerify } = require('jose');

const issuer = `${process.env.SSO_URL}/realms/${process.env.SSO_REALM}`;

const jwks = createRemoteJWKSet(
  new URL(`${issuer}/protocol/openid-connect/certs`)
);

const allowedClientIds = [
  process.env.SSO_CLIENT_ID,
  ...(process.env.SSO_ALLOWED_CLIENTS?.split(',') || []),
]
  .map(id => id.trim())
  .filter(Boolean);

// Shared authentication logic
async function authenticate(req, res, next, allowedClients) {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Missing bearer token' });
    }

    const accessToken = authHeader.slice(7);

    // Verify signature, issuer, audience and expiration
    const { payload } = await jwtVerify(accessToken, jwks, {
      issuer,
      audience: process.env.SSO_CLIENT_ID,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'iat', 'sub']
    });

    // Ensure this is an access token
    if (payload.typ !== 'Bearer') {
      return res.status(401).json({ error: 'Invalid token type' });
    }

    const clientId = payload.azp || payload.client_id;

    if (!clientId || !allowedClients.includes(clientId)) {
      return res.status(403).json({ error: 'Client is not authorized' });
    }

    req.token = accessToken;
    req.tokenClaims = payload;
    next();
  } catch (error) {
    console.error('Authentication failed:', error.message);

    return res.status(401).json({ error: 'Invalid access token' });
  }
}

// Allow configured integration clients
function integrationAuth(req, res, next) {
  return authenticate(req, res, next, allowedClientIds);
}

// Replacement for protectedRoute()
function protectedRoute() {
  return (req, res, next) =>
    authenticate(req, res, next, [process.env.SSO_CLIENT_ID]);
}

module.exports = { integrationAuth, protectedRoute };
