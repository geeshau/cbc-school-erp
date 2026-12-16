# ⚡ Quick Security Reference Guide

## 🚨 Critical Security Actions

### Before First Deployment
```bash
# 1. Generate secrets
openssl rand -hex 32  # Repeat 4 times for all required secrets

# 2. Set environment variables
export SESSION_PEPPER="<generated-secret>"
export ENCRYPTION_KEY="<generated-secret>"
export API_SECRET="<generated-secret>"
export CSRF_SECRET="<generated-secret>"
export NODE_ENV="production"
export ALLOWED_ORIGIN="https://your-domain.com"

# 3. Run security tests
chmod +x SECURITY_TESTING.sh
./SECURITY_TESTING.sh

# 4. Check dependencies
npm audit
```

## 🔒 Key Security Features Enabled

| Feature | Status | Purpose |
|---------|--------|---------|
| CSRF Tokens | ✅ | Prevent cross-site requests |
| Rate Limiting | ✅ | Prevent brute force attacks |
| Input Sanitization | ✅ | Prevent XSS attacks |
| Security Headers | ✅ | Prevent clickjacking, MIME sniffing |
| CORS Validation | ✅ | Prevent unauthorized origins |
| Session Encryption | ✅ | Protect session tokens |
| Audit Logging | ✅ | Track all sensitive operations |
| Error Masking | ✅ | Prevent information disclosure |
| Request Signing | ✅ | Verify request integrity |
| Email Validation | ✅ | Prevent invalid account creation |

## ⚠️ Common Mistakes to Avoid

❌ **DON'T:**
- Store secrets in code or `.env` file
- Use `console.log()` for sensitive data
- Disable security headers
- Trust user input without validation
- Use `eval()` or `Function()` on user input
- Commit credentials to git
- Use plain HTTP in production
- Ignore `npm audit` warnings
- Share passwords via email or Slack
- Disable HTTPS

✅ **DO:**
- Use environment variables for secrets
- Store `.env` in `.gitignore`
- Rotate secrets quarterly
- Use HTTPS everywhere
- Validate and sanitize all inputs
- Use parameterized queries
- Enable security headers
- Run `npm audit` monthly
- Use password managers
- Enable 2FA for admin accounts

## 🛡️ Security Checklist

### Weekly
- [ ] Review audit logs
- [ ] Check for suspicious login attempts
- [ ] Verify HTTPS is working

### Monthly
- [ ] Run `npm audit`
- [ ] Update dependencies
- [ ] Review security headers
- [ ] Check firewall rules

### Quarterly
- [ ] Rotate secrets
- [ ] Review access controls
- [ ] Penetration testing
- [ ] Security training

### Annually
- [ ] Full security audit
- [ ] Compliance check
- [ ] Update incident response plan
- [ ] Review security policies

## 🔑 Secret Management

### Generate Secrets
```bash
# Terminal command to generate 32-character hex strings
openssl rand -hex 32

# Output: 8a3f9b7c2e1d5a4f9b8c3e7d2f5a4b8c (example)
```

### Store Secrets Safely
```bash
# Option 1: Environment Variables (Recommended)
export ENCRYPTION_KEY="your-secret-here"

# Option 2: Secrets Manager (AWS Secrets Manager, HashiCorp Vault)
# Option 3: .env file (Dev only - add to .gitignore)
# DO NOT: Hardcode in source files
```

### Rotate Secrets
```bash
# Every 3 months:
openssl rand -hex 32  # Generate new secret
# Update in secrets manager
# Restart application
```

## 🚨 Incident Response

### If You Suspect a Breach

1. **Stop & Isolate**
   ```bash
   # Stop the application immediately
   systemctl stop pcea-erp
   # Isolate the server from network if possible
   ```

2. **Rotate Credentials**
   ```bash
   # Generate new secrets
   openssl rand -hex 32
   # Update all credentials
   # Reset user passwords
   ```

3. **Review Logs**
   ```bash
   # Check access logs for suspicious activity
   tail -f /var/log/pcea-erp/access.log
   
   # Check audit logs
   tail -f /var/log/pcea-erp/audit.log
   ```

4. **Notify Stakeholders**
   - Email: security@pceastandrews.org
   - Document: What, when, who affected
   - Advise users to change passwords

## 📊 Monitoring

### Key Metrics to Watch

```bash
# Monitor failed login attempts
grep "failed login" /var/log/pcea-erp/audit.log | wc -l

# Monitor rate limit hits
grep "429\|Too many requests" /var/log/pcea-erp/access.log | wc -l

# Monitor errors
grep "ERROR\|500" /var/log/pcea-erp/app.log | wc -l

# Monitor database activity
# Check MongoDB slow query log
# Monitor query performance
```

## 🔗 Important Links

- **OWASP Top 10**: https://owasp.org/Top10/
- **npm Security**: https://docs.npmjs.com/cli/v8/commands/npm-audit
- **Node.js Security**: https://nodejs.org/en/docs/guides/security/
- **Express Best Practices**: https://expressjs.com/en/advanced/best-practice-security.html

## 💬 Getting Help

### Report Security Issues
📧 Email: security@pceastandrews.org

Do NOT:
- Create public GitHub issues for vulnerabilities
- Share vulnerability details publicly
- Share sensitive information in Slack

Do:
- Email security team immediately
- Include: description, impact, reproduction steps
- Use PGP encryption if available
- Wait for response before public disclosure

## 🧪 Testing Security

### Quick Test
```bash
./SECURITY_TESTING.sh
```

### Full Test
```bash
# 1. Run automated tests
npm test

# 2. Run security audit
npm audit

# 3. Check dependencies
npm outdated

# 4. Run TypeScript check
npx tsc --noEmit

# 5. Run linting
npm run lint
```

## 📝 Reference Files

| File | Purpose |
|------|---------|
| `SECURITY.md` | Comprehensive security documentation |
| `SECURITY_TESTING.sh` | Automated security tests |
| `.env.example` | Environment variable template |
| `src/lib/security.ts` | Security utilities |
| `src/middleware/securityMiddleware.ts` | Security middleware |

---

**Last Updated**: 2026-12-15  
**Security Level**: 🟢 PRODUCTION READY  
**Next Security Audit**: 2027-01-15
