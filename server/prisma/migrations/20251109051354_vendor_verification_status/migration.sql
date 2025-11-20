-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_audit_logs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT,
    "action" TEXT NOT NULL,
    "resource" TEXT NOT NULL,
    "resourceId" TEXT,
    "oldData" TEXT,
    "newData" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "audit_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_audit_logs" ("action", "createdAt", "id", "ipAddress", "newData", "oldData", "resource", "resourceId", "userAgent", "userId") SELECT "action", "createdAt", "id", "ipAddress", "newData", "oldData", "resource", "resourceId", "userAgent", "userId" FROM "audit_logs";
DROP TABLE "audit_logs";
ALTER TABLE "new_audit_logs" RENAME TO "audit_logs";
CREATE INDEX "audit_logs_userId_idx" ON "audit_logs"("userId");
CREATE INDEX "audit_logs_createdAt_idx" ON "audit_logs"("createdAt");
CREATE TABLE "new_vendors" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "shopName" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "verificationToken" TEXT,
    "verificationTokenExpiresAt" DATETIME,
    "businessLicense" TEXT,
    "taxId" TEXT,
    "latitude" REAL NOT NULL,
    "longitude" REAL NOT NULL,
    "address" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "zipCode" TEXT NOT NULL,
    "mondayHours" TEXT,
    "tuesdayHours" TEXT,
    "wednesdayHours" TEXT,
    "thursdayHours" TEXT,
    "fridayHours" TEXT,
    "saturdayHours" TEXT,
    "sundayHours" TEXT,
    "serviceRadius" INTEGER NOT NULL DEFAULT 5,
    "advanceBooking" INTEGER NOT NULL DEFAULT 7,
    "cancellation" INTEGER NOT NULL DEFAULT 24,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "vendors_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_vendors" ("address", "advanceBooking", "businessLicense", "cancellation", "city", "createdAt", "description", "fridayHours", "id", "latitude", "longitude", "mondayHours", "saturdayHours", "serviceRadius", "shopName", "state", "status", "sundayHours", "taxId", "thursdayHours", "tuesdayHours", "updatedAt", "userId", "wednesdayHours", "zipCode") SELECT "address", "advanceBooking", "businessLicense", "cancellation", "city", "createdAt", "description", "fridayHours", "id", "latitude", "longitude", "mondayHours", "saturdayHours", "serviceRadius", "shopName", "state", "status", "sundayHours", "taxId", "thursdayHours", "tuesdayHours", "updatedAt", "userId", "wednesdayHours", "zipCode" FROM "vendors";
DROP TABLE "vendors";
ALTER TABLE "new_vendors" RENAME TO "vendors";
CREATE UNIQUE INDEX "vendors_userId_key" ON "vendors"("userId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
