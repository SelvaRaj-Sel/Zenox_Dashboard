-- Users added from the Zenox Users page (SQL Server).
-- Run once on the Zenox_DB database with an account that may create tables.
-- The two super admins are not stored here; they come from BC/.env.

IF OBJECT_ID(N'ZenoxUsers', N'U') IS NULL
CREATE TABLE ZenoxUsers (
  Id INT IDENTITY(1,1) PRIMARY KEY,
  Username NVARCHAR(50) NOT NULL UNIQUE,
  PasswordHash NVARCHAR(100) NOT NULL,   -- bcrypt hash, never the real password
  Role NVARCHAR(20) NOT NULL,            -- 'admin' or 'user'
  CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
