-- Existing MySQL 8.4 installation with the original 12 tables only.
-- Back up first; do not also run full 01-schema.sql on this populated database.
SET NAMES utf8mb4 COLLATE utf8mb4_0900_bin;
SET SESSION time_zone = '+00:00';

CREATE TABLE `annual_reports` (
  `id` VARCHAR(100) NOT NULL,
  `financial_year` VARCHAR(9) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `current_file_id` VARCHAR(100) NULL,
  `published` BIGINT NOT NULL DEFAULT 0,
  `archived_at` BIGINT NULL,
  `revision` BIGINT NOT NULL DEFAULT 1,
  `created_at` BIGINT NOT NULL,
  `updated_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `annual_reports_financial_year_uq` (`financial_year`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE `annual_report_files` (
  `id` VARCHAR(100) NOT NULL,
  `report_id` VARCHAR(100) NOT NULL,
  `file_key` VARCHAR(512) NOT NULL,
  `file_name` VARCHAR(160) NOT NULL,
  `file_size` BIGINT NOT NULL,
  `sha256` VARCHAR(64) NOT NULL,
  `uploaded_by` VARCHAR(100) NOT NULL,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  KEY `annual_report_files_report` (`report_id`,`created_at` DESC),
  CONSTRAINT `fk_annual_report_files_report_id` FOREIGN KEY (`report_id`) REFERENCES `annual_reports` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE `annual_report_requests` (
  `id` VARCHAR(100) NOT NULL,
  `reference` VARCHAR(32) NOT NULL,
  `request_key` VARCHAR(36) NOT NULL,
  `request_fingerprint` VARCHAR(64) NOT NULL,
  `report_id` VARCHAR(100) NOT NULL,
  `file_id` VARCHAR(100) NOT NULL,
  `financial_year` VARCHAR(9) NOT NULL,
  `report_title` VARCHAR(180) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `company` VARCHAR(255) NOT NULL,
  `email` VARCHAR(254) NOT NULL,
  `mobile` VARCHAR(16) NOT NULL,
  `source_page` VARCHAR(500) NOT NULL,
  `draft_subject` VARCHAR(180) NOT NULL,
  `draft_body` LONGTEXT NOT NULL,
  `status` VARCHAR(20) NOT NULL DEFAULT 'new',
  `revision` BIGINT NOT NULL DEFAULT 1,
  `prepared_at` BIGINT NULL,
  `sent_at` BIGINT NULL,
  `created_at` BIGINT NOT NULL,
  `updated_at` BIGINT NOT NULL,
  `updated_by` VARCHAR(100) NULL,
  PRIMARY KEY (`id`),
  KEY `annual_report_requests_status` (`status`,`created_at` DESC),
  KEY `annual_report_requests_year` (`financial_year`,`created_at` DESC),
  KEY `annual_report_requests_created` (`created_at` DESC,`id`),
  UNIQUE KEY `annual_report_requests_request_key_uq` (`request_key`),
  UNIQUE KEY `annual_report_requests_reference_uq` (`reference`),
  CONSTRAINT `fk_annual_report_requests_file_id` FOREIGN KEY (`file_id`) REFERENCES `annual_report_files` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_annual_report_requests_report_id` FOREIGN KEY (`report_id`) REFERENCES `annual_reports` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `ck_annual_request_status` CHECK (`status` IN ('new','prepared','sent','closed'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE `annual_report_limits` (
  `key` VARCHAR(64) NOT NULL,
  `count` BIGINT NOT NULL,
  `window_start` BIGINT NOT NULL,
  PRIMARY KEY (`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
