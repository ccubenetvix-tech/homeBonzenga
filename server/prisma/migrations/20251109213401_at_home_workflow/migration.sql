-- CreateTable
CREATE TABLE "service_catalog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "duration" INTEGER NOT NULL DEFAULT 60,
    "customerPrice" REAL NOT NULL,
    "vendorPayout" REAL NOT NULL,
    "category" TEXT,
    "icon" TEXT,
    "allowsProducts" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "booking_products" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "bookingId" TEXT NOT NULL,
    "productCatalogId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unitPrice" REAL NOT NULL,
    "vendorPayout" REAL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "booking_products_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "booking_products_productCatalogId_fkey" FOREIGN KEY ("productCatalogId") REFERENCES "product_catalog" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "product_catalog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT,
    "image" TEXT,
    "customerPrice" REAL NOT NULL,
    "vendorPayout" REAL NOT NULL,
    "sku" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "service_catalog_products" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "serviceCatalogId" TEXT NOT NULL,
    "productCatalogId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "optional" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "service_catalog_products_serviceCatalogId_fkey" FOREIGN KEY ("serviceCatalogId") REFERENCES "service_catalog" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "service_catalog_products_productCatalogId_fkey" FOREIGN KEY ("productCatalogId") REFERENCES "product_catalog" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_booking_items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "bookingId" TEXT NOT NULL,
    "serviceId" TEXT,
    "catalogServiceId" TEXT,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "price" REAL NOT NULL,
    "basePrice" REAL,
    "vendorPayout" REAL,
    "duration" INTEGER,
    "name" TEXT,
    "description" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "booking_items_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "booking_items_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "services" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "booking_items_catalogServiceId_fkey" FOREIGN KEY ("catalogServiceId") REFERENCES "service_catalog" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_booking_items" ("bookingId", "createdAt", "id", "price", "quantity", "serviceId") SELECT "bookingId", "createdAt", "id", "price", "quantity", "serviceId" FROM "booking_items";
DROP TABLE "booking_items";
ALTER TABLE "new_booking_items" RENAME TO "booking_items";
CREATE INDEX "booking_items_bookingId_idx" ON "booking_items"("bookingId");
CREATE INDEX "booking_items_serviceId_idx" ON "booking_items"("serviceId");
CREATE INDEX "booking_items_catalogServiceId_idx" ON "booking_items"("catalogServiceId");
CREATE TABLE "new_bookings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "customerId" TEXT NOT NULL,
    "vendorId" TEXT,
    "managerId" TEXT,
    "catalogServiceId" TEXT,
    "employeeId" TEXT,
    "bookingType" TEXT NOT NULL DEFAULT 'AT_HOME',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "scheduledDate" DATETIME NOT NULL,
    "scheduledTime" TEXT NOT NULL,
    "duration" INTEGER NOT NULL,
    "subtotal" REAL NOT NULL,
    "discount" REAL NOT NULL DEFAULT 0,
    "tax" REAL NOT NULL DEFAULT 0,
    "total" REAL NOT NULL,
    "serviceSubtotal" REAL NOT NULL DEFAULT 0,
    "productSubtotal" REAL NOT NULL DEFAULT 0,
    "vendorPayout" REAL,
    "platformRevenue" REAL,
    "includeProducts" BOOLEAN NOT NULL DEFAULT false,
    "addressId" TEXT NOT NULL,
    "notes" TEXT,
    "cancellationReason" TEXT,
    "managerAssignedAt" DATETIME,
    "vendorRespondedAt" DATETIME,
    "beauticianAssignedAt" DATETIME,
    "customerNotifiedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "bookings_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "bookings_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "vendors" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "bookings_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "bookings_catalogServiceId_fkey" FOREIGN KEY ("catalogServiceId") REFERENCES "service_catalog" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "bookings_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "bookings_addressId_fkey" FOREIGN KEY ("addressId") REFERENCES "addresses" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_bookings" ("addressId", "bookingType", "cancellationReason", "createdAt", "customerId", "discount", "duration", "employeeId", "id", "notes", "scheduledDate", "scheduledTime", "status", "subtotal", "tax", "total", "updatedAt", "vendorId") SELECT "addressId", "bookingType", "cancellationReason", "createdAt", "customerId", "discount", "duration", "employeeId", "id", "notes", "scheduledDate", "scheduledTime", "status", "subtotal", "tax", "total", "updatedAt", "vendorId" FROM "bookings";
DROP TABLE "bookings";
ALTER TABLE "new_bookings" RENAME TO "bookings";
CREATE INDEX "bookings_customerId_idx" ON "bookings"("customerId");
CREATE INDEX "bookings_vendorId_idx" ON "bookings"("vendorId");
CREATE INDEX "bookings_managerId_idx" ON "bookings"("managerId");
CREATE INDEX "bookings_catalogServiceId_idx" ON "bookings"("catalogServiceId");
CREATE INDEX "bookings_employeeId_idx" ON "bookings"("employeeId");
CREATE INDEX "bookings_bookingType_idx" ON "bookings"("bookingType");
CREATE INDEX "bookings_scheduledDate_idx" ON "bookings"("scheduledDate");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "service_catalog_slug_key" ON "service_catalog"("slug");

-- CreateIndex
CREATE INDEX "booking_products_bookingId_idx" ON "booking_products"("bookingId");

-- CreateIndex
CREATE INDEX "booking_products_productCatalogId_idx" ON "booking_products"("productCatalogId");

-- CreateIndex
CREATE UNIQUE INDEX "product_catalog_slug_key" ON "product_catalog"("slug");

-- CreateIndex
CREATE INDEX "service_catalog_products_productCatalogId_idx" ON "service_catalog_products"("productCatalogId");

-- CreateIndex
CREATE UNIQUE INDEX "service_catalog_products_serviceCatalogId_productCatalogId_key" ON "service_catalog_products"("serviceCatalogId", "productCatalogId");
