-- Zenox database for TiDB (also works on MySQL 8).
-- Run in the TiDB Cloud SQL Editor, or: mysql --ssl-mode=VERIFY_IDENTITY -h <host> -P 4000 -u <user> -p < zenox-tidb.sql
-- Exported from the local MySQL 8.0 database on 2026-12-01.

CREATE DATABASE IF NOT EXISTS zenox
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_unicode_ci;

USE zenox;

-- ---------------------------------------------------------------------------
-- Schema
-- Column names are PascalCase; BC/src/models/Plant.js aliases them to camelCase.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `Plants` (
  `Id`        INT          NOT NULL AUTO_INCREMENT,
  `Name`      VARCHAR(150) NOT NULL,
  `Code`      VARCHAR(100) DEFAULT NULL,
  `Location`  VARCHAR(300) NOT NULL,          -- "City, District, State"
  `Latitude`  DOUBLE       DEFAULT NULL,
  `Longitude` DOUBLE       DEFAULT NULL,
  `CreatedAt` DATETIME(6)  NOT NULL,          -- stored as UTC (pool uses timezone 'Z')
  `MqttTopic` VARCHAR(200) DEFAULT NULL,      -- exact topic the plant's HMI publishes to
  `VncIp`     VARCHAR(100) DEFAULT NULL,      -- HMI VNC address shown on fault/warning
  PRIMARY KEY (`Id`),
  UNIQUE KEY `UX_Plants_MqttTopic` (`MqttTopic`)
) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Data (current plants). Ids are kept so existing links/sessions still match.
-- ---------------------------------------------------------------------------
INSERT INTO `Plants` (`Id`, `Name`, `Code`, `Location`, `Latitude`, `Longitude`, `CreatedAt`, `MqttTopic`) VALUES
  (10, 'Zenox_Office', '001', 'Ambattur, Tamil Nadu', 13.09237703589916, 80.16244333717623, '2026-11-30 10:34:44.137000', 'zenox01'),
  (11, 'srichakra',    '01',  'Guindy, Tamil Nadu',   13.0375286,        80.2297098,        '2026-11-30 10:35:43.582000', 'srichakratest_01');

-- Check
SELECT Id, Name, Code, Location, MqttTopic FROM `Plants` ORDER BY Id;
