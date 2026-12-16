# 🔐 Security Policy & Best Practices

## Critical Security Fixes Applied

### ✅ IMPLEMENTED PROTECTIONS

1. **CSRF Token Protection** 
   - CSRF tokens required for all state-changing requests
   - Tokens validated on server-side
   - Implementation: `src/middleware/securityMiddleware.ts`

2. **Rate Limiting**
   - Login attempts limited to 5 per 15 minutes per IP
   - API requests limited to 100 per 15 minutes per IP
   - Automatic lockout after threshold exceeded
   - Implementation: `src/middleware/securityMiddleware.ts`

3. **Input Sanitization**
   - All user inputs sanitized to prevent XSS
   - Dangerous characters removed (<, >, etc)
   - Event handlers stripped (onclick=, etc)
   - Input length limited to 500 characters
   - Implementation: `src/lib/security.ts`

4. **Request Validation**
   - Content-Type validation (must be application/json)
   - Request size limits (max 1000KB)
   - Email format validation
   - Password strength validation

5. **Security Headers**
   - X-Frame-Options: DENY (prevent clickjacking)
   - X-Content-Type-Options: nosniff (prevent MIME sniffing)
   - X-XSS-Protection: enabled
   - Content-Security-Policy: restrictive
   - Referrer-Policy: strict-origin-when-cross-origin
   - HSTS: enabled in production

6. **CORS Origin Validation**
   - Only whitelisted origins allowed
   - Credentials validation for cross-origin requests
   - OPTIONS preflight handled correctly

7. **Session Security**
   - 24-hour session expiration
   - Session tokens hashed and stored securely
   - Remember-me functionality limited to 7 days
   - SessionStorage used instead of localStorage for sensitive data

8. **Encryption**
   - Sensitive data encrypted using AES-256-GCM
   - Request signatures using HMAC-SHA256
   - Password hashing using scrypt
   - Timestamps included to prevent replay attacks

9. **Audit Logging**
   - All sensitive operations logged
   - IP addresses tracked
   - Failed authentication attempts recorded
   - Suspicious activities flagged
   - Implementation: `src/middleware/securityMiddleware.ts`

10. **Error Handling**
    - Generic error messages (no info disclosure)
    - Stack traces hidden in production
    - Sensitive data masked in logs
    - Implementation: `src/middleware/securityMiddleware.ts`

## Security Configuration

### Environment Variables (.env)

Required security variables:

```bash
# Session security
SESSION_PEPPER=<generate-with-openssl-rand-hex-32>

# Data encryption
ENCRYPTION_KEY=<generate-with-openssl-rand-hex-32>

# Request signing
API_SECRET=<generate-with-openssl-rand-hex-32>

# CSRF protection
CSRF_SECRET=<generate-with-openssl-rand-hex-32>

# CORS whitelist
ALLOWED_ORIGIN=https://your-domain.com
```

**Generate secure secrets:**
```bash
openssl rand -hex 32
```

### Database Security

- **MongoDB**: Use strong credentials and IP whitelisting
- **In-Memory**: Data reset on server restart (dev only)
- **Backups**: Encrypt all backups
- **Access**: Limit to authenticated users only

## Deployment Security Checklist

### Before Production

- [ ] Generate all secrets with `openssl rand -hex 32`
- [ ] Store secrets in environment variables (never in code)
- [ ] Enable HTTPS/TLS (certificate from Let's Encrypt)
- [ ] Set `NODE_ENV=production`
- [ ] Enable security headers in production mode
- [ ] Configure CORS to production domain only
- [ ] Set up MongoDB with strong authentication
- [ ] Enable database backups and encryption
- [ ] Configure firewall rules
- [ ] Set up rate limiting (use Redis for distributed systems)
- [ ] Enable request logging and monitoring
- [ ] Set up intrusion detection
- [ ] Configure SMTP for email notifications
- [ ] Run security dependency scan: `npm audit`
- [ ] Run OWASP ZAP or similar security scanner

### Ongoing Maintenance

- [ ] Run `npm audit` monthly and update dependencies
- [ ] Rotate secrets quarterly
- [ ] Review audit logs weekly
- [ ] Update OS and security patches
- [ ] Monitor for suspicious activities
- [ ] Perform penetration testing annually
- [ ] Update security policies as needed

## Common Vulnerabilities Fixed

### OWASP Top 10 Mitigations

1. **Broken Access Control** → Role-based access control implemented
2. **Cryptographic Failures** → AES-256-GCM encryption for sensitive data
3. **Injection** → Input sanitization and parameterized queries
4. **Insecure Design** → Security-first architecture
5. **Security Misconfiguration** → Security headers and CORS validation
6. **Vulnerable Components** → Dependency auditing and updates
7. **Authentication Failures** → CSRF tokens, rate limiting, session validation
8. **Data Integrity Failures** → Request signatures and encryption
9. **Logging & Monitoring Gaps** → Audit logging implemented
10. **SSRF** → Input validation on URLs

## Testing Security

### Manual Testing

```bash
# Check for XSS vulnerabilities
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"<script>alert(1)</script>@test.com","password":"test"}'

# Check rate limiting
for i in {1..10}; do
  curl -X POST http://localhost:3000/api/auth/login \
    -H "Content-Type: application/json" \
    -d '{"email":"test@test.com","password":"wrong"}'
done

# Check CSRF protection
curl -X POST http://localhost:3000/api/users \
  -H "Content-Type: application/json" \
  -d '{"name":"test"}'
# Should fail without X-CSRF-Token header
```

### Automated Testing

```bash
# Run security audit
npm audit

# Run dependency check
npm run security-check

# Run OWASP ZAP scan
zaproxy --configfile zap-config.conf
```

## Incident Response

### If Security Breach Occurs

1. **Immediate Actions**
   - Isolate affected systems
   - Stop the application
   - Preserve logs and forensic evidence
   - Notify stakeholders

2. **Investigation**
   - Analyze logs to determine scope
   - Identify affected data
   - Review security monitoring alerts
   - Contact affected users

3. **Remediation**
   - Patch vulnerabilities
   - Rotate all secrets/credentials
   - Reset user passwords
   - Update security policies

4. **Post-Incident**
   - Document root cause
   - Implement preventive measures
   - Update incident response plan
   - Conduct security training

## Reporting Security Issues

**DO NOT** open public issues for security vulnerabilities.

Please report security issues to: **security@pceastandrews.org**

Include:
- Description of vulnerability
- Steps to reproduce
- Potential impact
- Suggested fix (if applicable)

## References

- [OWASP Top 10](https://owasp.org/Top10/)
- [OWASP Testing Guide](https://owasp.org/www-project-web-security-testing-guide/)
- [Node.js Security Best Practices](https://nodejs.org/en/docs/guides/security/)
- [Express Security](https://expressjs.com/en/advanced/best-practice-security.html)
- [CWE Top 25](https://cwe.mitre.org/top25/)
