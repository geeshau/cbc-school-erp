/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * Security middleware for Express server
 * Implements CORS validation, rate limiting, request validation, and security headers
 */

import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';

// Rate limiting store (use Redis in production)
const rateLimitStore = new Map<string, { count: number; resetTime: number }>();

/**
 * Extract client IP from request
 */
function getClientIP(req: Request): string {
  return (
    (req.headers['x-forwarded-for'] as string)?.split(',')[0].trim() ||
    (req.headers['x-real-ip'] as string) ||
    req.socket.remoteAddress ||
    'unknown'
  );
}

/**
 * CORS validation middleware - only allow trusted origins
 */
export function corsValidation(req: Request, res: Response, next: NextFunction): void {
  const origin = req.headers.origin;
  const allowedOrigins = [
    'http://localhost:3000',
    'http://localhost:5173',
    'http://localhost:4173',
    process.env.ALLOWED_ORIGIN || 'http://localhost:3000',
  ].filter(Boolean);

  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }

  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, PATCH, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-CSRF-Token, X-Request-Signature');
  res.setHeader('Access-Control-Max-Age', '86400');

  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }

  next();
}

/**
 * Security headers middleware
 */
export function securityHeaders(req: Request, res: Response, next: NextFunction): void {
  // Prevent clickjacking
  res.setHeader('X-Frame-Options', 'DENY');

  // Prevent MIME sniffing
  res.setHeader('X-Content-Type-Options', 'nosniff');

  // Enable XSS protection
  res.setHeader('X-XSS-Protection', '1; mode=block');

  // Content Security Policy
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self' http://localhost:*"
  );

  // Referrer Policy
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  // Permissions Policy
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');

  // HSTS (Strict-Transport-Security) - only in production
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  next();
}

/**
 * Rate limiting middleware
 */
export function rateLimit(windowMs: number = 15 * 60 * 1000, maxRequests: number = 100) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = getClientIP(req);
    const now = Date.now();

    let record = rateLimitStore.get(ip);

    if (!record || now > record.resetTime) {
      record = { count: 0, resetTime: now + windowMs };
      rateLimitStore.set(ip, record);
    }

    record.count++;

    res.setHeader('X-RateLimit-Limit', maxRequests.toString());
    res.setHeader('X-RateLimit-Remaining', Math.max(0, maxRequests - record.count).toString());
    res.setHeader('X-RateLimit-Reset', new Date(record.resetTime).toISOString());

    if (record.count > maxRequests) {
      res.status(429).json({
        error: 'Too many requests. Please try again later.',
        retryAfter: Math.ceil((record.resetTime - now) / 1000),
      });
      return;
    }

    next();
  };
}

/**
 * Request size limit middleware
 */
export function requestSizeLimit(maxSizeKB: number = 1000) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const contentLength = parseInt(req.headers['content-length'] || '0', 10);
    const maxSizeBytes = maxSizeKB * 1024;

    if (contentLength > maxSizeBytes) {
      res.status(413).json({
        error: `Request body too large. Maximum size: ${maxSizeKB}KB`,
      });
      return;
    }

    next();
  };
}

/**
 * Request validation middleware
 */
export function validateRequest(req: Request, res: Response, next: NextFunction): void {
  // Validate Content-Type for POST/PUT requests
  if (['POST', 'PUT', 'PATCH'].includes(req.method)) {
    const contentType = req.headers['content-type'];
    if (!contentType?.includes('application/json')) {
      res.status(400).json({
        error: 'Content-Type must be application/json',
      });
      return;
    }
  }

  next();
}

/**
 * CSRF token validation middleware
 */
export function validateCSRFToken(req: Request, res: Response, next: NextFunction): void {
  // Skip for GET and HEAD requests
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }

  const token = req.headers['x-csrf-token'] as string;
  const sessionToken = req.session?.csrfToken as string;

  if (!token || !sessionToken) {
    res.status(403).json({
      error: 'CSRF token missing or invalid',
    });
    return;
  }

  if (token !== sessionToken) {
    res.status(403).json({
      error: 'CSRF token validation failed',
    });
    return;
  }

  next();
}

/**
 * Request signature validation middleware
 */
export function validateRequestSignature(req: Request, res: Response, next: NextFunction): void {
  const signature = req.headers['x-request-signature'] as string;

  if (!signature) {
    // Signature optional for now, but recommended
    return next();
  }

  const payload = JSON.stringify(req.body || {});
  const secret = process.env.API_SECRET || 'default-secret';

  const expectedSignature = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex');

  try {
    const isValid = crypto.timingSafeEqual(
      Buffer.from(signature),
      Buffer.from(expectedSignature)
    );

    if (!isValid) {
      res.status(401).json({
        error: 'Request signature verification failed',
      });
      return;
    }
  } catch {
    res.status(401).json({
      error: 'Request signature verification failed',
    });
    return;
  }

  next();
}

/**
 * Audit logging middleware
 */
export function auditLog(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();
  const ip = getClientIP(req);

  // Log sensitive operations
  if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(req.method)) {
    console.log(
      `[AUDIT] ${new Date().toISOString()} | ${ip} | ${req.method} ${req.path} | User: ${(req as any).user?.email || 'anonymous'}`
    );
  }

  res.on('finish', () => {
    const duration = Date.now() - start;
    if (res.statusCode >= 400) {
      console.warn(
        `[AUDIT-ERROR] ${new Date().toISOString()} | ${ip} | ${req.method} ${req.path} | Status: ${res.statusCode} | Duration: ${duration}ms`
      );
    }
  });

  next();
}

/**
 * Error handler with safe error messages
 */
export function errorHandler(err: any, req: Request, res: Response, next: NextFunction): void {
  console.error('[ERROR]', err);

  // Don't expose internal error details to client
  const statusCode = err.statusCode || 500;
  const message = statusCode === 500 ? 'Internal server error' : err.message;

  res.status(statusCode).json({
    error: message,
    ...(process.env.NODE_ENV === 'development' && { details: err.stack }),
  });
}
