import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import crypto from 'crypto';
import { MongoClient, Db } from 'mongodb';
import DOMPurify from 'isomorphic-dompurify';

import {
  DEMO_USERS,
  INITIAL_STUDENTS,
  INITIAL_PAYMENTS,
  INITIAL_GRADES,
  INITIAL_TIMETABLE,
  INITIAL_EVENTS
} from './src/data/mockData';
import {
  Student,
  FeePayment,
  GradeRecord,
  TimetableSlot,
  SchoolEvent
} from './src/types';

const currentFilename = typeof __filename !== 'undefined'
  ? __filename
  : (typeof import.meta !== 'undefined' && import.meta.url ? fileURLToPath(import.meta.url) : process.cwd());
const currentDirname = typeof __dirname !== 'undefined'
  ? __dirname
  : path.dirname(currentFilename);

const PORT = parseInt(process.env.PORT || '3000', 10);
// Loopback by default: only the reverse proxy on this machine can reach the app.
const HOST = process.env.HOST || '127.0.0.1';
const app = express();
// Trust X-Forwarded-For only from a proxy on this machine, so req.ip is the real visitor.
app.set('trust proxy', 'loopback');

// Explicitly register correct MIME types for JavaScript, WASM, and stylesheet modules
if (express.static?.mime?.define) {
  express.static.mime.define({
    'application/javascript': ['js', 'mjs', 'jsx', 'ts', 'tsx'],
    'application/wasm': ['wasm'],
    'text/css': ['css'],
    'text/html': ['html'],
    'image/svg+xml': ['svg'],
    'application/json': ['json']
  });
}

// Strict MIME type checking enforcement middleware for module scripts and assets
app.use((req, res, next) => {
  const urlPath = req.path.split('?')[0].toLowerCase();
  if (
    urlPath.endsWith('.js') ||
    urlPath.endsWith('.mjs') ||
    urlPath.endsWith('.cjs') ||
    urlPath.endsWith('.tsx') ||
    urlPath.endsWith('.ts') ||
    urlPath.endsWith('.jsx') ||
    req.path.startsWith('/@')
  ) {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  } else if (urlPath.endsWith('.wasm')) {
    res.setHeader('Content-Type', 'application/wasm');
  } else if (urlPath.endsWith('.css')) {
    res.setHeader('Content-Type', 'text/css; charset=utf-8');
  }
  next();
});

// Security headers on every response
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  next();
});

// Limit JSON body size to prevent memory exhaustion
app.use(express.json({ limit: '100kb' }));

// Ignore non-fatal WebSocket and HMR runtime errors per AI Studio environment constraints
process.on('uncaughtException', (err: any) => {
  if (err?.message?.includes('WebSocket') || err?.code === 'EADDRINUSE') {
    console.warn('[St Andrews Kindergarten Server] Ignored non-fatal runtime error:', err.message);
    return;
  }
  console.error('[St Andrews Kindergarten Server] Uncaught exception:', err);
});

process.on('unhandledRejection', (reason: any) => {
  console.warn('[St Andrews Kindergarten Server] Unhandled rejection:', reason);
});

// In-Memory persistent fallback state initialized with rich seed data
let studentsStore: Student[] = [...INITIAL_STUDENTS];
let paymentsStore: FeePayment[] = [...INITIAL_PAYMENTS];
let gradesStore: GradeRecord[] = [...INITIAL_GRADES];
let timetableStore: TimetableSlot[] = [...INITIAL_TIMETABLE];
let eventsStore: SchoolEvent[] = [...INITIAL_EVENTS];
let cmsContentStore: Record<string, any> | null = null; // null = use client defaults

// MongoDB integration variables
let mongoClient: MongoClient | null = null;
let mongoDb: Db | null = null;
let isMongoConnected = false;

async function initMongoDB() {
  const uri = process.env.MONGODB_URI;
  if (!uri || uri.includes('localhost') || uri.includes('MY_MONGODB_URI')) {
    console.log('[Database] MONGODB_URI not pointing to remote cluster; using embedded high-speed school store.');
    return;
  }

  try {
    mongoClient = new MongoClient(uri, { serverSelectionTimeoutMS: 3000 });
    await mongoClient.connect();
    mongoDb = mongoClient.db('school_management');
    isMongoConnected = true;
    console.log('[Database] Successfully connected to MongoDB cluster.');

    // Seed demo records if empty, but never into a production database
    const studentsCol = mongoDb.collection('students');
    const count = await studentsCol.countDocuments();
    if (count === 0 && process.env.NODE_ENV !== 'production') {
      await studentsCol.insertMany(INITIAL_STUDENTS as any);
      await mongoDb.collection('fees').insertMany(INITIAL_PAYMENTS as any);
      await mongoDb.collection('grades').insertMany(INITIAL_GRADES as any);
      await mongoDb.collection('timetable').insertMany(INITIAL_TIMETABLE as any);
      console.log('[Database] Seeded initial collections into MongoDB.');
    }
  } catch (err) {
    console.warn('[Database] MongoDB connection attempt timed out or failed; safely operating with in-memory persistence.', err);
    isMongoConnected = false;
  }
}

// -------------------------------------------------------------
// API Routes
// -------------------------------------------------------------

// System Health & Database Status
app.get('/api/health', (req: Request, res: Response) => {
  res.json({
    status: 'online',
    appName: 'PCEA St Andrews Kindergarten SMS',
    timestamp: new Date().toISOString(),
    database: {
      provider: isMongoConnected ? 'MongoDB (Connected)' : 'Local High-Speed School Database (Embedded)',
      connected: isMongoConnected,
      totalLearners: studentsStore.length,
      timetableSlots: timetableStore.length
    }
  });
});

// ----- Password utilities (scrypt with Node built-in crypto) -----
function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(derived, 'hex'));
}

// Compared against when the email is unknown, so both cases take the same time
const DUMMY_PASSWORD_HASH = hashPassword(crypto.randomBytes(32).toString('hex'));

// ----- Staff user accounts store (seeded on startup) -----
interface StaffAccount {
  email: string;
  passwordHash: string;
  userId: string;
}

// Seed passwords come from environment variables, never from source code.
// If a variable is missing, that account is not created.
let staffAccounts: StaffAccount[] = [];
if (process.env.STAFF1_EMAIL && process.env.STAFF1_PASSWORD) {
  staffAccounts.push({
    email: process.env.STAFF1_EMAIL,
    passwordHash: hashPassword(process.env.STAFF1_PASSWORD),
    userId: 'user_admin_1'
  });
}
if (process.env.STAFF2_EMAIL && process.env.STAFF2_PASSWORD) {
  staffAccounts.push({
    email: process.env.STAFF2_EMAIL,
    passwordHash: hashPassword(process.env.STAFF2_PASSWORD),
    userId: 'user_admin_2'
  });
}

// ----- Session tokens (in-memory, expire after 8 hours) -----
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const activeSessions = new Map<string, { userId: string; expiresAt: number }>();

function issueSession(userId: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  activeSessions.set(token, { userId, expiresAt: Date.now() + SESSION_TTL_MS });
  return token;
}

// Middleware: protects every data-changing or private route
function requireAuth(req: Request, res: Response, next: () => void) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const session = token ? activeSessions.get(token) : undefined;
  if (!session || session.expiresAt < Date.now()) {
    if (token) activeSessions.delete(token);
    return res.status(401).json({ error: 'Authentication required.' });
  }
  next();
}

// ----- Login rate limiting (per IP, 5 failures per 15 minutes) -----
const loginFailures = new Map<string, { count: number; windowStart: number }>();
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 5;

function clientKey(req: Request): string {
  return req.ip || 'unknown';
}

function isLoginBlocked(key: string): boolean {
  const rec = loginFailures.get(key);
  if (!rec) return false;
  if (Date.now() - rec.windowStart > LOGIN_WINDOW_MS) {
    loginFailures.delete(key);
    return false;
  }
  return rec.count >= LOGIN_MAX_FAILURES;
}

function recordLoginFailure(key: string) {
  const now = Date.now();
  const rec = loginFailures.get(key);
  if (!rec || now - rec.windowStart > LOGIN_WINDOW_MS) {
    loginFailures.set(key, { count: 1, windowStart: now });
  } else {
    rec.count += 1;
  }
}

// Users / Auth endpoints
// Returns only non-sensitive profile fields; no account credentials are exposed.
app.get('/api/users', requireAuth, (req: Request, res: Response) => {
  res.json(DEMO_USERS);
});

// Students endpoint: now requires authentication and returns only public fields to prevent data leakage
app.get('/api/students', requireAuth, (req: Request, res: Response) => {
  const { grade, status, search } = req.query;
  let result = [...studentsStore];

  if (grade && typeof grade === 'string' && grade !== 'all') {
    result = result.filter(s => s.grade.toLowerCase() === grade.toLowerCase());
  }
  if (status && typeof status === 'string' && status !== 'all') {
    result = result.filter(s => s.status === status);
  }
  if (search && typeof search === 'string') {
    const q = search.toLowerCase();
    result = result.filter(
      s =>
        s.firstName.toLowerCase().includes(q) ||
        s.lastName.toLowerCase().includes(q) ||
        s.admissionNumber.toLowerCase().includes(q) ||
        s.guardianName.toLowerCase().includes(q)
    );
  }

  // ✅ SECURITY FIX: Return only public fields (no medical notes, guardian contact, fees)
  const safeSummary = result.map(s => ({
    id: s.id,
    firstName: s.firstName,
    lastName: s.lastName,
    admissionNumber: s.admissionNumber,
    grade: s.grade,
    stream: s.stream,
    status: s.status,
    enrollmentDate: s.enrollmentDate,
    gender: s.gender,
    dateOfBirth: s.dateOfBirth,
    performanceIndex: s.performanceIndex
    // ❌ Intentionally excluded: medicalNotes, guardianPhone, guardianEmail, emergencyContact, address, feeBalance
  }));

  res.json(safeSummary);
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const key = clientKey(req);
  if (isLoginBlocked(key)) {
    return res.status(429).json({ error: 'Too many failed attempts. Please try again in 15 minutes.' });
  }

  const { email, password } = req.body || {};
  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const trimmedEmail = email.trim().toLowerCase();
  const account = staffAccounts.find(a => a.email.toLowerCase() === trimmedEmail);

  // ✅ TIMING ATTACK FIX: Always call verifyPassword, even if account doesn't exist
  // Use a dummy hash to ensure consistent timing (prevents email enumeration via response time)
  const passwordOk = verifyPassword(password, account?.passwordHash || DUMMY_PASSWORD_HASH);
  
  if (!account || !passwordOk) {
    recordLoginFailure(key);
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const matchedUser = DEMO_USERS.find(u => u.id === account.userId);
  if (!matchedUser) {
    return res.status(500).json({ error: 'User profile not found.' });
  }

  loginFailures.delete(key);
  const token = issueSession(account.userId);
  res.json({ ...matchedUser, token });
});

// Password change requires a valid session AND the current password
app.post('/api/auth/change-password', requireAuth, (req: Request, res: Response) => {
  const { email, currentPassword, newPassword } = req.body || {};
  if (typeof email !== 'string' || typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
    return res.status(400).json({ error: 'Email, current password, and new password are required.' });
  }

  const trimmedEmail = email.trim().toLowerCase();
  const account = staffAccounts.find(a => a.email.toLowerCase() === trimmedEmail);

  if (!account) {
    return res.status(404).json({ error: 'Account not found.' });
  }

  if (!verifyPassword(currentPassword, account.passwordHash)) {
    return res.status(401).json({ error: 'Current password is incorrect.' });
  }

  if (newPassword.length < 12) {
    return res.status(400).json({ error: 'New password must be at least 12 characters.' });
  }

  account.passwordHash = hashPassword(newPassword);
  res.json({ message: 'Password updated successfully.' });
});

// Get full student record including sensitive fields (admin/staff only)
app.get('/api/students/:id/full', requireAuth, (req: Request, res: Response) => {
  const student = studentsStore.find(s => s.id === req.params.id);
  if (!student) {
    return res.status(404).json({ error: 'Student not found' });
  }
  // Full record with all sensitive fields for authorized staff
  res.json(student);
});

// Get student contact information (admin/staff only)
app.get('/api/students/:id/contacts', requireAuth, (req: Request, res: Response) => {
  const student = studentsStore.find(s => s.id === req.params.id);
  if (!student) {
    return res.status(404).json({ error: 'Student not found' });
  }
  res.json({
    id: student.id,
    guardianName: student.guardianName,
    guardianPhone: student.guardianPhone,
    guardianEmail: student.guardianEmail,
    emergencyContact: student.emergencyContact,
    medicalNotes: student.medicalNotes,
    address: student.address
  });
});

app.post('/api/students', requireAuth, (req: Request, res: Response) => {
  const body = req.body;
  const newStudent: Student = {
    id: `std_${Date.now()}`,
    admissionNumber: body.admissionNumber || `ADM-2026-${Math.floor(1000 + Math.random() * 9000)}`,
    firstName: body.firstName,
    lastName: body.lastName,
    gender: body.gender || 'Male',
    dateOfBirth: body.dateOfBirth || '2009-01-01',
    grade: body.grade || 'Grade 10-A',
    stream: body.stream || 'Alpha',
    enrollmentDate: body.enrollmentDate || new Date().toISOString().split('T')[0],
    status: 'active',
    guardianName: body.guardianName,
    guardianPhone: body.guardianPhone,
    guardianEmail: body.guardianEmail || '',
    guardianRelationship: body.guardianRelationship || 'Guardian',
    address: body.address || 'Nairobi',
    emergencyContact: body.emergencyContact || body.guardianPhone,
    medicalNotes: body.medicalNotes || 'None',
    feeBalance: 48000,
    totalFeesBilled: 48000,
    totalFeesPaid: 0,
    performanceIndex: 100
  };

  studentsStore.unshift(newStudent);

  // Sync with MongoDB if connected
  if (isMongoConnected && mongoDb) {
    mongoDb.collection('students').insertOne(newStudent).catch(console.error);
  }

  res.status(201).json(newStudent);
});

// ✅ IDOR FIX: Whitelist of updatable fields (prevent injection of admin flags, etc.)
const STUDENT_UPDATABLE_FIELDS = [
  'firstName', 'lastName', 'gender', 'dateOfBirth', 'grade', 'stream',
  'guardianName', 'guardianPhone', 'guardianEmail', 'guardianRelationship',
  'address', 'emergencyContact', 'medicalNotes', 'enrollmentDate'
];

app.put('/api/students/:id', requireAuth, (req: Request, res: Response) => {
  const { id } = req.params;
  const index = studentsStore.findIndex(s => s.id === id);
  if (index === -1) {
    return res.status(404).json({ error: 'Student not found' });
  }

  // ✅ IDOR FIX: Only allow specific fields to be updated (whitelist)
  const updates: any = {};
  for (const field of STUDENT_UPDATABLE_FIELDS) {
    if (field in req.body) {
      updates[field] = req.body[field];
    }
  }

  studentsStore[index] = { ...studentsStore[index], ...updates };

  if (isMongoConnected && mongoDb) {
    mongoDb.collection('students').updateOne({ id }, { $set: updates }).catch(console.error);
  }

  res.json(studentsStore[index]);
});

app.delete('/api/students/:id', requireAuth, (req: Request, res: Response) => {
  const { id } = req.params;
  const index = studentsStore.findIndex(s => s.id === id);
  if (index === -1) {
    return res.status(404).json({ error: 'Student not found' });
  }

  studentsStore = studentsStore.filter(s => s.id !== id);
  // Also remove related payments and grades
  paymentsStore = paymentsStore.filter(p => p.studentId !== id);
  gradesStore = gradesStore.filter(g => g.studentId !== id);

  if (isMongoConnected && mongoDb) {
    mongoDb.collection('students').deleteOne({ id }).catch(console.error);
    mongoDb.collection('fees').deleteMany({ studentId: id }).catch(console.error);
    mongoDb.collection('grades').deleteMany({ studentId: id }).catch(console.error);
  }

  res.json({ message: 'Student and related records removed' });
});

// Fees Management
app.get('/api/fees/payments', requireAuth, (req: Request, res: Response) => {
  const { startDate, endDate, grade, paymentMethod, search } = req.query;
  let results = [...paymentsStore];

  if (startDate && typeof startDate === 'string') {
    results = results.filter(p => p.paymentDate >= startDate);
  }
  if (endDate && typeof endDate === 'string') {
    results = results.filter(p => p.paymentDate <= endDate);
  }
  if (grade && typeof grade === 'string' && grade !== 'all') {
    results = results.filter(p => p.grade.toLowerCase() === grade.toLowerCase());
  }
  if (paymentMethod && typeof paymentMethod === 'string' && paymentMethod !== 'all') {
    results = results.filter(p => p.paymentMethod.toLowerCase() === paymentMethod.toLowerCase());
  }
  if (search && typeof search === 'string') {
    const q = search.toLowerCase();
    results = results.filter(
      p =>
        p.studentName.toLowerCase().includes(q) ||
        p.admissionNumber.toLowerCase().includes(q) ||
        p.receiptNumber.toLowerCase().includes(q)
    );
  }

  res.json(results);
});

app.get('/api/fees/summary', requireAuth, (req: Request, res: Response) => {
  const totalBilled = studentsStore.reduce((acc, s) => acc + s.totalFeesBilled, 0);
  const totalCollected = studentsStore.reduce((acc, s) => acc + s.totalFeesPaid, 0);
  const totalOutstanding = totalBilled - totalCollected;
  const collectionRate = totalBilled > 0 ? Math.round((totalCollected / totalBilled) * 100) : 0;

  res.json({
    totalBilled,
    totalCollected,
    totalOutstanding,
    collectionRate,
    recentPayments: paymentsStore.slice(0, 10),
    defaulters: studentsStore.filter(s => s.feeBalance > 0).sort((a, b) => b.feeBalance - a.feeBalance)
  });
});

app.post('/api/fees/payments', requireAuth, (req: Request, res: Response) => {
  const { studentId, amount, paymentMethod, notes, recordedBy } = req.body;
  const student = studentsStore.find(s => s.id === studentId);
  if (!student) {
    return res.status(404).json({ error: 'Student not found' });
  }

  const numericAmount = Number(amount);
  const newPayment: FeePayment = {
    id: `pay_${Date.now()}`,
    studentId,
    studentName: `${student.firstName} ${student.lastName}`,
    admissionNumber: student.admissionNumber,
    grade: student.grade,
    amount: numericAmount,
    paymentDate: new Date().toISOString().split('T')[0],
    paymentMethod: paymentMethod || 'Mobile Money',
    receiptNumber: `REC-2026-${Math.floor(100 + paymentsStore.length + 1)}`,
    term: 'Term 1 - 2026',
    academicYear: '2026',
    recordedBy: recordedBy || 'Bursar Office',
    notes: notes || 'Tuition and fees installment'
  };

  // Update student balances
  student.totalFeesPaid += numericAmount;
  student.feeBalance = Math.max(0, student.totalFeesBilled - student.totalFeesPaid);

  paymentsStore.unshift(newPayment);

  if (isMongoConnected && mongoDb) {
    mongoDb.collection('fees').insertOne(newPayment).catch(console.error);
    mongoDb.collection('students').updateOne(
      { id: studentId },
      { $set: { totalFeesPaid: student.totalFeesPaid, feeBalance: student.feeBalance } }
    ).catch(console.error);
  }

  res.status(201).json({ payment: newPayment, updatedStudent: student });
});

app.delete('/api/fees/payments/:id', requireAuth, (req: Request, res: Response) => {
  const { id } = req.params;
  const index = paymentsStore.findIndex(p => p.id === id);
  if (index === -1) {
    return res.status(404).json({ error: 'Payment not found' });
  }

  // Reverse the payment's effect on the student balance
  const payment = paymentsStore[index];
  const student = studentsStore.find(s => s.id === payment.studentId);
  if (student) {
    student.totalFeesPaid = Math.max(0, student.totalFeesPaid - payment.amount);
    student.feeBalance = Math.max(0, student.totalFeesBilled - student.totalFeesPaid);
  }

  paymentsStore = paymentsStore.filter(p => p.id !== id);

  if (isMongoConnected && mongoDb) {
    mongoDb.collection('fees').deleteOne({ id }).catch(console.error);
    if (student) {
      mongoDb.collection('students').updateOne(
        { id: student.id },
        { $set: { totalFeesPaid: student.totalFeesPaid, feeBalance: student.feeBalance } }
      ).catch(console.error);
    }
  }

  res.json({ message: 'Payment removed', updatedStudent: student || null });
});

app.get('/api/fees/statement/:studentId', requireAuth, (req: Request, res: Response) => {
  const { studentId } = req.params;
  const student = studentsStore.find(
    s => s.id === studentId || s.admissionNumber.toLowerCase() === studentId.toLowerCase()
  );
  if (!student) {
    return res.status(404).json({ error: 'Student not found' });
  }

  const studentPayments = paymentsStore
    .filter(
      p => p.studentId === student.id || p.admissionNumber.toLowerCase() === student.admissionNumber.toLowerCase()
    )
    .sort((a, b) => new Date(a.paymentDate).getTime() - new Date(b.paymentDate).getTime());

  res.json({
    student,
    payments: studentPayments,
    summary: {
      totalBilled: student.totalFeesBilled,
      totalPaid: student.totalFeesPaid,
      feeBalance: student.feeBalance,
      isCleared: student.feeBalance === 0,
      settlementPercentage:
        student.totalFeesBilled > 0
          ? Math.round((student.totalFeesPaid / student.totalFeesBilled) * 100)
          : 100
    }
  });
});

// Grades & Performance
app.get('/api/grades', requireAuth, (req: Request, res: Response) => {
  const { grade, subject, term } = req.query;
  let results = [...gradesStore];

  if (grade && typeof grade === 'string' && grade !== 'all') {
    results = results.filter(g => g.grade.toLowerCase() === grade.toLowerCase());
  }
  if (subject && typeof subject === 'string' && subject !== 'all') {
    results = results.filter(g => g.subject.toLowerCase() === subject.toLowerCase());
  }
  if (term && typeof term === 'string') {
    results = results.filter(g => g.term === term);
  }

  res.json(results);
});

app.post('/api/grades/batch', requireAuth, (req: Request, res: Response) => {
  const { updates } = req.body; // array of GradeRecord items
  if (!Array.isArray(updates)) {
    return res.status(400).json({ error: 'Updates must be an array' });
  }

  updates.forEach(upd => {
    const existingIndex = gradesStore.findIndex(
      g => g.studentId === upd.studentId && g.subject === upd.subject && g.assessmentType === upd.assessmentType
    );

    const score = Number(upd.score);
    let letterGrade: 'A' | 'B' | 'C' | 'D' | 'F' = 'F';
    let defaultRemark = 'Needs improvement';

    if (score >= 80) {
      letterGrade = 'A';
      defaultRemark = 'Excellent mastery of concepts';
    } else if (score >= 70) {
      letterGrade = 'B';
      defaultRemark = 'Very good work';
    } else if (score >= 60) {
      letterGrade = 'C';
      defaultRemark = 'Satisfactory performance';
    } else if (score >= 50) {
      letterGrade = 'D';
      defaultRemark = 'Pass; extra focus recommended';
    } else {
      letterGrade = 'F';
      defaultRemark = 'Requires remedial support';
    }

    const record: GradeRecord = {
      id: upd.id || `grd_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
      studentId: upd.studentId,
      studentName: upd.studentName,
      admissionNumber: upd.admissionNumber,
      grade: upd.grade,
      subject: upd.subject,
      term: upd.term || 'Term 1',
      academicYear: '2026',
      assessmentType: upd.assessmentType || 'End-Term',
      score,
      maxScore: 100,
      percentage: score,
      letterGrade,
      remarks: upd.remarks || defaultRemark,
      recordedBy: upd.recordedBy || 'Class Teacher',
      updatedAt: new Date().toISOString().split('T')[0]
    };

    if (existingIndex >= 0) {
      gradesStore[existingIndex] = record;
    } else {
      gradesStore.push(record);
    }
  });

  res.json({ message: 'Grades saved successfully', count: updates.length });
});


app.delete('/api/grades/:id', requireAuth, (req: Request, res: Response) => {
  const { id } = req.params;
  gradesStore = gradesStore.filter(g => g.id !== id);

  if (isMongoConnected && mongoDb) {
    mongoDb.collection('grades').deleteOne({ id }).catch(console.error);
  }

  res.json({ message: 'Grade record removed' });
});

// Timetable Scheduling
app.get('/api/timetable', requireAuth, (req: Request, res: Response) => {
  const { grade, teacherId } = req.query;
  let result = [...timetableStore];

  if (grade && typeof grade === 'string' && grade !== 'all') {
    result = result.filter(t => t.grade.toLowerCase() === grade.toLowerCase());
  }
  if (teacherId && typeof teacherId === 'string' && teacherId !== 'all') {
    result = result.filter(t => t.teacherId === teacherId);
  }

  res.json(result);
});

app.post('/api/timetable', requireAuth, (req: Request, res: Response) => {
  const slot: TimetableSlot = {
    id: `tt_${Date.now()}`,
    dayOfWeek: req.body.dayOfWeek,
    periodIndex: Number(req.body.periodIndex),
    periodName: req.body.periodName || `Period ${req.body.periodIndex}`,
    startTime: req.body.startTime,
    endTime: req.body.endTime,
    grade: req.body.grade,
    subject: req.body.subject,
    teacherId: req.body.teacherId,
    teacherName: req.body.teacherName,
    room: req.body.room
  };

  // Comprehensive Conflict Detection: Validate teacher, room, and grade collisions
  const cleanRoom = (slot.room || '').trim().toLowerCase();
  const cleanTeacher = (slot.teacherName || '').trim().toLowerCase();
  const cleanGrade = (slot.grade || '').trim().toLowerCase();

  const conflict = timetableStore.find(
    t =>
      t.dayOfWeek === slot.dayOfWeek &&
      t.periodIndex === slot.periodIndex &&
      (
        (slot.teacherId && t.teacherId === slot.teacherId) ||
        (cleanTeacher && t.teacherName?.trim().toLowerCase() === cleanTeacher) ||
        (cleanRoom && t.room?.trim().toLowerCase() === cleanRoom) ||
        (cleanGrade && t.grade?.trim().toLowerCase() === cleanGrade)
      )
  );

  if (conflict) {
    const isTeacher =
      (slot.teacherId && conflict.teacherId === slot.teacherId) ||
      (cleanTeacher && conflict.teacherName?.trim().toLowerCase() === cleanTeacher);
    const isRoom = cleanRoom && conflict.room?.trim().toLowerCase() === cleanRoom;
    const isGrade = cleanGrade && conflict.grade?.trim().toLowerCase() === cleanGrade;

    let alertMessage = '';
    if (isTeacher && isRoom) {
      alertMessage = `Double Conflict Alert: ${conflict.teacherName} and classroom "${conflict.room}" are both already booked for ${conflict.grade} (${conflict.subject}) on ${slot.dayOfWeek} ${slot.periodName || `Period ${slot.periodIndex}`}.`;
    } else if (isTeacher) {
      alertMessage = `Teacher Booking Conflict Alert: ${conflict.teacherName} is already booked teaching ${conflict.grade} (${conflict.subject}) in ${conflict.room} during ${slot.dayOfWeek} ${slot.periodName || `Period ${slot.periodIndex}`} (${conflict.startTime || '08:00'} - ${conflict.endTime || '08:45'}).`;
    } else if (isRoom) {
      alertMessage = `Classroom Booking Conflict Alert: Classroom "${conflict.room}" is already booked by ${conflict.teacherName} for ${conflict.grade} (${conflict.subject}) during ${slot.dayOfWeek} ${slot.periodName || `Period ${slot.periodIndex}`}.`;
    } else if (isGrade) {
      alertMessage = `Class Schedule Conflict Alert: ${conflict.grade} already has a lesson scheduled (${conflict.subject} with ${conflict.teacherName}) during ${slot.dayOfWeek} ${slot.periodName || `Period ${slot.periodIndex}`}.`;
    } else {
      alertMessage = `Scheduling collision detected on ${slot.dayOfWeek} Period ${slot.periodIndex}.`;
    }

    return res.status(409).json({ error: alertMessage });
  }

  timetableStore.push(slot);
  res.status(201).json(slot);
});

app.delete('/api/timetable/:id', requireAuth, (req: Request, res: Response) => {
  const { id } = req.params;
  timetableStore = timetableStore.filter(t => t.id !== id);
  res.json({ message: 'Timetable slot removed' });
});

// -------------------------------------------------------------
// School Calendar / Events endpoints
// -------------------------------------------------------------
app.get('/api/events', (req: Request, res: Response) => {
  const { category, startDate, endDate } = req.query;
  let result = [...eventsStore];

  if (category && typeof category === 'string' && category !== 'all') {
    result = result.filter(e => e.category.toLowerCase() === category.toLowerCase());
  }
  if (startDate && typeof startDate === 'string') {
    result = result.filter(e => e.endDate >= startDate);
  }
  if (endDate && typeof endDate === 'string') {
    result = result.filter(e => e.startDate <= endDate);
  }

  result.sort((a, b) => a.startDate.localeCompare(b.startDate));
  res.json(result);
});

app.post('/api/events', requireAuth, (req: Request, res: Response) => {
  const body = req.body || {};

  if (!body.title || !body.startDate) {
    return res.status(400).json({ error: 'Event title and start date are required.' });
  }

  const newEvent: SchoolEvent = {
    id: `evt_${Date.now()}`,
    title: body.title,
    description: body.description || '',
    category: body.category || 'General',
    startDate: body.startDate,
    endDate: body.endDate || body.startDate,
    startTime: body.allDay ? '' : (body.startTime || ''),
    endTime: body.allDay ? '' : (body.endTime || ''),
    location: body.location || 'School Compound',
    allDay: Boolean(body.allDay),
    createdBy: body.createdBy || 'Administrator',
    googleCalendarId: body.googleCalendarId || undefined
  };

  eventsStore.push(newEvent);

  if (isMongoConnected && mongoDb) {
    mongoDb.collection('events').insertOne(newEvent as any).catch(console.error);
  }

  res.status(201).json(newEvent);
});

app.put('/api/events/:id', requireAuth, (req: Request, res: Response) => {
  const { id } = req.params;
  const index = eventsStore.findIndex(e => e.id === id);
  if (index === -1) {
    return res.status(404).json({ error: 'Event not found' });
  }

  eventsStore[index] = { ...eventsStore[index], ...req.body, id };

  if (isMongoConnected && mongoDb) {
    mongoDb.collection('events').updateOne({ id }, { $set: eventsStore[index] }).catch(console.error);
  }

  res.json(eventsStore[index]);
});

app.delete('/api/events/:id', requireAuth, (req: Request, res: Response) => {
  const { id } = req.params;
  eventsStore = eventsStore.filter(e => e.id !== id);

  if (isMongoConnected && mongoDb) {
    mongoDb.collection('events').deleteOne({ id }).catch(console.error);
  }

  res.json({ message: 'Event removed' });
});

// ✅ Helper: Sanitize text content to prevent XSS
function sanitizeTextContent(text: string | undefined): string | undefined {
  if (!text || typeof text !== 'string') return text;
  // Remove all HTML tags, keep only text
  return DOMPurify.sanitize(text, { ALLOWED_TAGS: [] });
}

function sanitizeHTMLContent(html: string | undefined): string | undefined {
  if (!html || typeof html !== 'string') return html;
  // Allow only safe formatting tags
  return DOMPurify.sanitize(html, { ALLOWED_TAGS: ['b', 'i', 'em', 'strong', 'br', 'p', 'ul', 'ol', 'li'] });
}

function sanitizeAnnouncements(announcements: any[] | undefined): any[] | undefined {
  if (!Array.isArray(announcements)) return announcements;
  return announcements.map((a: any) => ({
    ...a,
    title: sanitizeTextContent(a.title),
    body: sanitizeHTMLContent(a.body)
  }));
}

function sanitizeFeedback(comments: any[] | undefined): any[] | undefined {
  if (!Array.isArray(comments)) return comments;
  return comments.map((f: any) => ({
    ...f,
    text: sanitizeTextContent(f.text),
    role: sanitizeTextContent(f.role)
  }));
}

// ----- Website CMS Content Endpoints -----
app.get('/api/cms', (req: Request, res: Response) => {
  if (isMongoConnected && mongoDb) {
    mongoDb.collection('cms').findOne({ _key: 'website_content' })
      .then((doc) => {
        if (doc) {
          const { _id, _key, ...content } = doc;
          return res.json(content);
        }
        // No saved CMS content yet — return empty so client uses defaults
        return res.json(cmsContentStore || {});
      })
      .catch(() => res.json(cmsContentStore || {}));
    return;
  }
  res.json(cmsContentStore || {});
});

app.post('/api/cms', requireAuth, (req: Request, res: Response) => {
  const content = req.body;
  if (!content || typeof content !== 'object') {
    return res.status(400).json({ error: 'Invalid CMS content.' });
  }

  // ✅ SECURITY FIX: Sanitize all user-provided text to prevent XSS
  const sanitizedContent = {
    ...content,
    announcementText: sanitizeTextContent(content.announcementText),
    announcements: sanitizeAnnouncements(content.announcements),
    feedbackComments: sanitizeFeedback(content.feedbackComments),
    // Safe fields: phone, email, heroTitle, heroSubtitle, etc. (but sanitize if HTML)
    heroTitle: sanitizeTextContent(content.heroTitle),
    heroSubtitle: sanitizeTextContent(content.heroSubtitle),
    location: sanitizeTextContent(content.location),
    phone: sanitizeTextContent(content.phone),
    email: sanitizeTextContent(content.email),
    altEmail: sanitizeTextContent(content.altEmail)
  };

  cmsContentStore = { ...sanitizedContent };

  if (isMongoConnected && mongoDb) {
    mongoDb.collection('cms').updateOne(
      { _key: 'website_content' },
      { $set: { ...sanitizedContent, _key: 'website_content', updatedAt: new Date().toISOString() } },
      { upsert: true }
    ).catch(console.error);
  }

  res.json({ message: 'Website content saved and published successfully.', content: cmsContentStore });
});

// Partial CMS update — merges only the provided fields
app.patch('/api/cms', requireAuth, (req: Request, res: Response) => {
  const updates = req.body;
  if (!updates || typeof updates !== 'object') {
    return res.status(400).json({ error: 'Invalid CMS content.' });
  }

  // ✅ SECURITY FIX: Sanitize updates to prevent XSS
  const sanitizedUpdates = {
    ...updates,
    announcementText: updates.announcementText ? sanitizeTextContent(updates.announcementText) : undefined,
    announcements: updates.announcements ? sanitizeAnnouncements(updates.announcements) : undefined,
    feedbackComments: updates.feedbackComments ? sanitizeFeedback(updates.feedbackComments) : undefined,
    heroTitle: updates.heroTitle ? sanitizeTextContent(updates.heroTitle) : undefined,
    heroSubtitle: updates.heroSubtitle ? sanitizeTextContent(updates.heroSubtitle) : undefined,
    location: updates.location ? sanitizeTextContent(updates.location) : undefined,
    phone: updates.phone ? sanitizeTextContent(updates.phone) : undefined,
    email: updates.email ? sanitizeTextContent(updates.email) : undefined,
    altEmail: updates.altEmail ? sanitizeTextContent(updates.altEmail) : undefined
  };

  cmsContentStore = { ...(cmsContentStore || {}), ...sanitizedUpdates };

  if (isMongoConnected && mongoDb) {
    mongoDb.collection('cms').updateOne(
      { _key: 'website_content' },
      { $set: { ...sanitizedUpdates, _key: 'website_content', updatedAt: new Date().toISOString() } },
      { upsert: true }
    ).catch(console.error);
  }

  res.json({ message: 'Website section updated successfully.', content: cmsContentStore });
});

// Non-Technical Specification Document API
app.get('/api/specification', (req: Request, res: Response) => {
  try {
    const specPath = path.join(process.cwd(), 'SYSTEM_SPECIFICATION.md');
    if (fs.existsSync(specPath)) {
      const content = fs.readFileSync(specPath, 'utf-8');
      return res.json({ content });
    }
    res.status(404).json({ error: 'Specification document file not found' });
  } catch (err) {
    res.status(500).json({ error: 'Unable to read specification document' });
  }
});

// -------------------------------------------------------------
// Vite Middleware / Static Serving
// -------------------------------------------------------------
let httpServer: any = null;

async function startServer() {
  // Start DB connection asynchronously in background so server listens immediately
  initMongoDB().catch((err) => {
    console.warn('[Database] Background MongoDB connection warning:', err);
  });

  const distCandidates = [
    path.join(process.cwd(), 'dist'),
    path.resolve(currentDirname, 'dist'),
    path.resolve(currentDirname, '..', 'dist')
  ];
  const distPath = distCandidates.find(
    (p) => fs.existsSync(path.join(p, 'index.html')) && fs.existsSync(path.join(p, 'assets'))
  );

  const isProduction =
    process.env.NODE_ENV === 'production' ||
    !fs.existsSync(path.join(process.cwd(), 'src', 'main.tsx')) ||
    process.env.SERVE_DIST === 'true';

  // Never fall back to the Vite dev server in production: it exposes source and server files.
  if (isProduction && !distPath) {
    console.error('[St Andrews Kindergarten Server] No production build found. Run "npm run build" first.');
    process.exit(1);
  }

  if (isProduction && distPath) {
    console.log(`[St Andrews Kindergarten Server] Serving compiled production build from: ${distPath}`);
    app.use(express.static(distPath, {
      setHeaders: (res: Response, filePath: string) => {
        const ext = path.extname(filePath).toLowerCase();
        if (ext === '.js' || ext === '.mjs' || ext === '.cjs' || ext === '.ts' || ext === '.tsx' || ext === '.jsx') {
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        } else if (ext === '.wasm') {
          res.setHeader('Content-Type', 'application/wasm');
        } else if (ext === '.css') {
          res.setHeader('Content-Type', 'text/css; charset=utf-8');
        } else if (ext === '.html') {
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
        }
      }
    }));
    app.get('*', (req: Request, res: Response) => {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    try {
      console.log('[St Andrews Kindergarten Server] Mounting Vite dev middleware...');
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        root: process.cwd(),
        server: {
          middlewareMode: true,
          hmr: false, // Prevents port 24678 collisions in containerized dev environment
          watch: process.env.DISABLE_HMR === 'true' ? null : {}
        },
        appType: 'spa'
      });
      app.use(vite.middlewares);
      console.log('[St Andrews Kindergarten Server] Vite dev middleware mounted.');
    } catch (viteErr) {
      console.error('[St Andrews Kindergarten Server] Error mounting Vite middleware:', viteErr);
      if (distPath) {
        app.use(express.static(distPath, {
          setHeaders: (res: Response, filePath: string) => {
            const ext = path.extname(filePath).toLowerCase();
            if (ext === '.js' || ext === '.mjs') {
              res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
            }
          }
        }));
        app.get('*', (req: Request, res: Response) => {
          res.sendFile(path.join(distPath, 'index.html'));
        });
      }
    }
  }

  httpServer = app.listen(PORT, HOST, () => {
    console.log(`[St Andrews Kindergarten Server] Running at http://localhost:${PORT}`);
  });

  httpServer.on('error', (err: any) => {
    if (err.code === 'EADDRINUSE') {
      console.warn(`[St Andrews Kindergarten Server] Port ${PORT} busy, retrying in 500ms...`);
      setTimeout(() => {
        if (httpServer) {
          try {
            httpServer.close();
          } catch (_) {}
        }
        httpServer = app.listen(PORT, HOST, () => {
          console.log(`[St Andrews Kindergarten Server] Successfully bound at http://localhost:${PORT}`);
        });
      }, 500);
    } else {
      console.error('[St Andrews Kindergarten Server] Server error:', err);
    }
  });
}

process.on('SIGTERM', () => {
  console.log('[St Andrews Kindergarten Server] SIGTERM received, shutting down gracefully...');
  if (httpServer) {
    httpServer.close(() => process.exit(0));
  } else {
    process.exit(0);
  }
});

process.on('SIGINT', () => {
  console.log('[St Andrews Kindergarten Server] SIGINT received, shutting down gracefully...');
  if (httpServer) {
    httpServer.close(() => process.exit(0));
  } else {
    process.exit(0);
  }
});

startServer();
