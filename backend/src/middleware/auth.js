export function requireAuth(req, res, next) {
  if (!req.session?.user) return res.status(401).json({ error: 'Authentication required' });
  next();
}

export function requireAdmin(req, res, next) {
  if (!req.session?.user) return res.status(401).json({ error: 'Authentication required' });
  if (req.session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Administrator access required' });
  next();
}

export function requireActiveAccount(req, res, next) {
  if (req.session?.user?.accountStatus === 'SUSPENDED') {
    req.session.destroy(() => {});
    return res.status(403).json({ error: 'Account suspended' });
  }
  next();
}
