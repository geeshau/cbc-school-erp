/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * Security utilities for PCEA St Andrews Kindergarten ERP
 * Implements CSRF protection, session validation, and input sanitization
 */

import crypto from 'crypto';

const CSRF_SECRET = process.env.CSRF_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TIMEOUT_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_LOGIN_ATTEMPTS = 5;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes

// In-memory store for rate limiting (use Redis in production)
const loginAttempts = new Map<string, { count: number; lockedUntil: number }>();

/**
 * Generate a CSRF token for form submissions
 */
export function generateCSRFToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Verify CSRF token from request
 */
export function verifyCSRFToken(token: string, sessionToken: string): boolean {
  try {
    // In production, store token hash in session and compare
    return crypto.timingSafeEqual(
      Buffer.from(token),
      Buffer.from(sessionToken)
    );
  } catch {
    return false;
  }
}

/**
 * Check if login is rate-limited for IP/email
 */
export function isLoginRateLimited(identifier: string): boolean {
  const attempt = loginAttempts.get(identifier);
  if (!attempt) return false;

  if (Date.now() < attempt.lockedUntil) {
    return true; // Still locked out
  }

  // Reset if lockout expired
  loginAttempts.delete(identifier);
  return false;
}

/**
 * Record failed login attempt
 */
export function recordFailedLogin(identifier: string): void {
  const attempt = loginAttempts.get(identifier) || { count: 0, lockedUntil: 0 };
  attempt.count += 1;

  if (attempt.count >= MAX_LOGIN_ATTEMPTS) {
    attempt.lockedUntil = Date.now() + LOGIN_LOCKOUT_MS;
  }

  loginAttempts.set(identifier, attempt);
}

/**
 * Clear login attempts for successful login
 */
export function clearLoginAttempts(identifier: string): void {
  loginAttempts.delete(identifier);
}

/**
 * Sanitize user input to prevent XSS
 */
export function sanitizeInput(input: string): string {
  if (typeof input !== 'string') return '';

  return input
    .replace(/[<>]/g, '') // Remove < and >
    .replace(/javascript:/gi, '') // Remove javascript: protocol
    .replace(/on\w+\s*=/gi, '') // Remove event handlers (onclick=, etc)
    .trim()
    .substring(0, 500); // Limit length
}

/**
 * Sanitize multiple fields
 */
export function sanitizeObject<T extends Record<string, any>>(obj: T): T {
  const sanitized = { ...obj };
  for (const key in sanitized) {
    if (typeof sanitized[key] === 'string') {
      sanitized[key] = sanitizeInput(sanitized[key]);
    }
  }
  return sanitized;
}

/**
 * Validate email format
 */
export function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email) && email.length <= 255;
}

/**
 * Validate strong password
 */
export function isStrongPassword(password: string): boolean {
  // Minimum 12 chars, 1 uppercase, 1 lowercase, 1 number, 1 special char
  return (
    password.length >= 12 &&
    /[A-Z]/.test(password) &&
    /[a-z]/.test(password) &&
    /[0-9]/.test(password) &&
    /[!@#$%^&*(),.?":{}|<>]/.test(password)
  );
}

/**
 * Generate secure session token
 */
export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Hash session token for storage (use argon2 in production)
 */
export function hashSessionToken(token: string): string {
  return crypto
    .createHash('sha256')
    .update(token + process.env.SESSION_PEPPER)
    .digest('hex');
}

/**
 * Validate session hasn't expired
 */
export function isSessionExpired(createdAt: number): boolean {
  return Date.now() - createdAt > SESSION_TIMEOUT_MS;
}

/**
 * Encrypt sensitive data
 */
export function encryptData(data: string): string {
  const key = Buffer.from(process.env.ENCRYPTION_KEY || 'default-key-change-in-production', 'utf8');
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

  let encrypted = cipher.update(data, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag();

  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted}`;
}

/**
 * Decrypt sensitive data
 */
export function decryptData(encryptedData: string): string {
  try {
    const [ivHex, authTagHex, encrypted] = encryptedData.split(':');
    const key = Buffer.from(process.env.ENCRYPTION_KEY || 'default-key-change-in-production', 'utf8');
    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  } catch {
    return '';
  }
}

/**
 * Generate request signature for API integrity
 */
export function signRequest(payload: string, secret: string): string {
  return crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex');
}

/**
 * Verify request signature
 */
export function verifyRequestSignature(payload: string, signature: string, secret: string): boolean {
  const expectedSignature = signRequest(payload, secret);
  try {
    return crypto.timingSafeEqual(
      Buffer.from(signature),
      Buffer.from(expectedSignature)
    );
  } catch {
    return false;
  }
}

/**
 * Mask sensitive data in logs
 */
export function maskSensitiveData(data: any): any {
  const masked = JSON.parse(JSON.stringify(data));

  const sensitiveFields = ['password', 'token', 'secret', 'apiKey', 'creditCard'];
  const recursiveMask = (obj: any) => {
    if (!obj || typeof obj !== 'object') return obj;
    for (const key in obj) {
      if (sensitiveFields.some(field => key.toLowerCase().includes(field.toLowerCase()))) {
        obj[key] = '***REDACTED***';
      } else if (typeof obj[key] === 'object') {
        recursiveMask(obj[key]);
      }
    }
  };

  recursiveMask(masked);
  return masked;
}
