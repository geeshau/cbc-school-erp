#!/bin/bash

# PCEA St Andrews Kindergarten ERP - Security Testing Script
# Run this before each deployment to verify security measures

echo "🔐 Starting Security Test Suite..."
echo ""

# Color codes
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

PASS=0
FAIL=0

# Test 1: Check for hardcoded secrets
echo "📋 Test 1: Checking for hardcoded secrets..."
if grep -r "password.*=.*['\"]" src/ --include="*.ts" --include="*.tsx" | grep -v "setState\|showPassword\|setPassword\|password-input"; then
  echo -e "${RED}❌ FAIL: Possible hardcoded passwords found${NC}"
  ((FAIL++))
else
  echo -e "${GREEN}✅ PASS: No hardcoded secrets detected${NC}"
  ((PASS++))
fi
echo ""

# Test 2: Check for console.log in production code
echo "📋 Test 2: Checking for debug console.log statements..."
if grep -r "console\.\(log\|debug\)" src/ --include="*.ts" --include="*.tsx" | grep -v "console.error\|console.warn"; then
  echo -e "${YELLOW}⚠️  WARNING: console.log statements found in source${NC}"
  echo "   (Remove these before production)"
  ((FAIL++))
else
  echo -e "${GREEN}✅ PASS: No debug logs found${NC}"
  ((PASS++))
fi
echo ""

# Test 3: Check for dangerouslySetInnerHTML
echo "📋 Test 3: Checking for XSS vulnerabilities (dangerouslySetInnerHTML)..."
if grep -r "dangerouslySetInnerHTML" src/ --include="*.tsx"; then
  echo -e "${RED}❌ FAIL: dangerouslySetInnerHTML found (XSS vulnerability)${NC}"
  ((FAIL++))
else
  echo -e "${GREEN}✅ PASS: No XSS vulnerabilities detected${NC}"
  ((PASS++))
fi
echo ""

# Test 4: Check for insecure fetch calls
echo "📋 Test 4: Checking for insecure HTTP calls..."
if grep -r "fetch.*http:" src/ --include="*.ts" --include="*.tsx"; then
  echo -e "${YELLOW}⚠️  WARNING: Insecure HTTP fetch calls found${NC}"
  echo "   (Use HTTPS in production)"
  ((FAIL++))
else
  echo -e "${GREEN}✅ PASS: No insecure HTTP calls detected${NC}"
  ((PASS++))
fi
echo ""

# Test 5: Check for localStorage usage of sensitive data
echo "📋 Test 5: Checking for sensitive data in localStorage..."
if grep -r "localStorage.setItem" src/ --include="*.ts" --include="*.tsx" | grep -E "(password|token|secret|apiKey|creditCard)"; then
  echo -e "${RED}❌ FAIL: Sensitive data stored in localStorage${NC}"
  ((FAIL++))
else
  echo -e "${GREEN}✅ PASS: No sensitive data in localStorage${NC}"
  ((PASS++))
fi
echo ""

# Test 6: Check for SQL injection patterns
echo "📋 Test 6: Checking for SQL injection vulnerabilities..."
if grep -r "SELECT.*\+" src/ --include="*.ts" | head -5; then
  echo -e "${YELLOW}⚠️  WARNING: Possible SQL concatenation found${NC}"
  echo "   (Use parameterized queries)"
  ((FAIL++))
else
  echo -e "${GREEN}✅ PASS: No SQL injection patterns found${NC}"
  ((PASS++))
fi
echo ""

# Test 7: Check environment file
echo "📋 Test 7: Checking .env file security..."
if [ -f ".env" ]; then
  if grep -E "^(PASSWORD|SECRET|API_KEY|DATABASE_URL)=.*" .env | grep -v "^#"; then
    echo -e "${YELLOW}⚠️  WARNING: Secrets in .env file (should be in environment variables)${NC}"
    ((FAIL++))
  else
    echo -e "${GREEN}✅ PASS: .env file looks secure${NC}"
    ((PASS++))
  fi
else
  echo -e "${GREEN}✅ PASS: No .env file (using environment variables)${NC}"
  ((PASS++))
fi
echo ""

# Test 8: Check for security headers
echo "📋 Test 8: Checking for security headers implementation..."
if grep -r "X-Frame-Options\|Content-Security-Policy\|X-Content-Type-Options" src/ --include="*.ts"; then
  echo -e "${GREEN}✅ PASS: Security headers implemented${NC}"
  ((PASS++))
else
  echo -e "${YELLOW}⚠️  WARNING: Security headers may not be fully implemented${NC}"
  ((FAIL++))
fi
echo ""

# Test 9: Check npm audit
echo "📋 Test 9: Running npm audit..."
npm audit --audit-level=moderate > /tmp/npm_audit.txt 2>&1
AUDIT_RESULT=$?
if [ $AUDIT_RESULT -eq 0 ]; then
  echo -e "${GREEN}✅ PASS: No critical npm vulnerabilities${NC}"
  ((PASS++))
else
  echo -e "${RED}❌ FAIL: Vulnerable dependencies detected${NC}"
  echo "   Run 'npm audit' for details"
  cat /tmp/npm_audit.txt | grep -E "^[0-9]+ (critical|high)"
  ((FAIL++))
fi
echo ""

# Test 10: Check TypeScript types
echo "📋 Test 10: Checking TypeScript compilation..."
npx tsc --noEmit > /tmp/tsc.txt 2>&1
TSC_RESULT=$?
if [ $TSC_RESULT -eq 0 ]; then
  echo -e "${GREEN}✅ PASS: TypeScript compilation successful${NC}"
  ((PASS++))
else
  echo -e "${YELLOW}⚠️  WARNING: TypeScript errors found${NC}"
  head -20 /tmp/tsc.txt
  ((FAIL++))
fi
echo ""

# Summary
echo "════════════════════════════════════════════════"
echo "SECURITY TEST SUMMARY"
echo "════════════════════════════════════════════════"
echo -e "${GREEN}✅ PASSED: $PASS${NC}"
echo -e "${RED}❌ FAILED: $FAIL${NC}"
echo ""

if [ $FAIL -eq 0 ]; then
  echo -e "${GREEN}🎉 All security tests passed!${NC}"
  exit 0
else
  echo -e "${RED}⚠️  Please fix the failed tests before deploying${NC}"
  exit 1
fi
