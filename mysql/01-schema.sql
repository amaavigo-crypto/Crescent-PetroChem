-- Crescent PetroChem | MySQL 8.4 | source commit 7021438fe7019eb029855e943c6b228c9ff182bf
-- Run once in a NEW empty database. No DROP/TRUNCATE and no seeded admin password.
-- DDL auto-commits in MySQL. Run without --force.
SET NAMES utf8mb4 COLLATE utf8mb4_0900_bin;
SET SESSION time_zone = '+00:00';

CREATE TABLE `admin_users` (
  `id` VARCHAR(100) NOT NULL,
  `username` VARCHAR(64) COLLATE utf8mb4_0900_as_ci NOT NULL,
  `display_name` VARCHAR(100) NOT NULL,
  `email` VARCHAR(254) NOT NULL DEFAULT '',
  `role` VARCHAR(16) NOT NULL,
  `password_hash` VARCHAR(255) NULL,
  `active` BIGINT NOT NULL DEFAULT 1,
  `must_change` BIGINT NOT NULL DEFAULT 1,
  `last_login` BIGINT NULL,
  `created_at` BIGINT NOT NULL,
  `updated_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `admin_users_username_uq` (`username`),
  CONSTRAINT `ck_admin_role` CHECK (`role` IN ('super_admin','admin','viewer'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE `admin_sessions` (
  `token_hash` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(100) NOT NULL,
  `platform_id` VARCHAR(255) NOT NULL,
  `csrf` VARCHAR(64) NOT NULL,
  `expires_at` BIGINT NOT NULL,
  PRIMARY KEY (`token_hash`),
  KEY `admin_sessions_user` (`user_id`),
  CONSTRAINT `fk_admin_sessions_user_id` FOREIGN KEY (`user_id`) REFERENCES `admin_users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE `admin_auth_limits` (
  `key` VARCHAR(64) NOT NULL,
  `attempts` BIGINT NOT NULL,
  `window_start` BIGINT NOT NULL,
  PRIMARY KEY (`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE `admin_audit` (
  `id` VARCHAR(100) NOT NULL,
  `actor_id` VARCHAR(100) NULL,
  `actor_name` VARCHAR(100) NOT NULL,
  `action` VARCHAR(100) NOT NULL,
  `target` LONGTEXT NOT NULL DEFAULT (''),
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  KEY `admin_audit_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE `catalog_products` (
  `id` VARCHAR(100) NOT NULL,
  `legacy_key` VARCHAR(100) NULL,
  `slug` VARCHAR(80) COLLATE utf8mb4_0900_as_ci NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `short_code` VARCHAR(24) NOT NULL,
  `tagline` VARCHAR(200) NOT NULL DEFAULT '',
  `description` LONGTEXT NOT NULL DEFAULT (''),
  `family_label` VARCHAR(250) NOT NULL DEFAULT '',
  `application_points` LONGTEXT NOT NULL DEFAULT ('[]'),
  `tone` VARCHAR(16) NOT NULL DEFAULT 'pp',
  `catalogue_url` VARCHAR(1000) NOT NULL DEFAULT '',
  `price_url` VARCHAR(1000) NOT NULL DEFAULT '',
  `sort_order` BIGINT NOT NULL DEFAULT 0,
  `published` BIGINT NOT NULL DEFAULT 0,
  `archived_at` BIGINT NULL,
  `revision` BIGINT NOT NULL DEFAULT 1,
  `created_at` BIGINT NOT NULL,
  `updated_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `catalog_products_slug_uq` (`slug`),
  UNIQUE KEY `catalog_products_legacy_key_uq` (`legacy_key`),
  CONSTRAINT `ck_product_points` CHECK (JSON_VALID(`application_points`) AND JSON_TYPE(`application_points`)='ARRAY')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE `catalog_grades` (
  `id` VARCHAR(100) NOT NULL,
  `product_id` VARCHAR(100) NOT NULL,
  `grade_code` VARCHAR(100) COLLATE utf8mb4_0900_as_ci NOT NULL,
  `family` VARCHAR(100) NOT NULL,
  `application` LONGTEXT NOT NULL,
  `sort_order` BIGINT NOT NULL DEFAULT 0,
  `published` BIGINT NOT NULL DEFAULT 0,
  `archived_at` BIGINT NULL,
  `pdf_key` VARCHAR(512) NULL,
  `pdf_name` VARCHAR(160) NULL,
  `pdf_size` BIGINT NULL,
  `pdf_uploaded_at` BIGINT NULL,
  `revision` BIGINT NOT NULL DEFAULT 1,
  `created_at` BIGINT NOT NULL,
  `updated_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  KEY `catalog_grades_product` (`product_id`,`sort_order`),
  UNIQUE KEY `catalog_grades_product_id_grade_code_uq` (`product_id`,`grade_code`),
  CONSTRAINT `fk_catalog_grades_product_id` FOREIGN KEY (`product_id`) REFERENCES `catalog_products` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE `catalog_imports` (
  `import_key` VARCHAR(191) NOT NULL,
  `applied_at` BIGINT NOT NULL,
  PRIMARY KEY (`import_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE `website_enquiries` (
  `id` VARCHAR(100) NOT NULL,
  `reference` VARCHAR(32) NOT NULL,
  `request_key` VARCHAR(36) NOT NULL,
  `request_fingerprint` VARCHAR(64) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `company` VARCHAR(255) NOT NULL,
  `email` VARCHAR(254) NOT NULL,
  `product_id` VARCHAR(100) NULL,
  `product_name` VARCHAR(255) NOT NULL DEFAULT '',
  `grade_id` VARCHAR(100) NULL,
  `grade_code` VARCHAR(100) COLLATE utf8mb4_0900_as_ci NOT NULL DEFAULT '',
  `industry` VARCHAR(80) NOT NULL DEFAULT '',
  `message` LONGTEXT NOT NULL,
  `source_page` VARCHAR(500) NOT NULL DEFAULT '/',
  `status` VARCHAR(20) NOT NULL DEFAULT 'new',
  `revision` BIGINT NOT NULL DEFAULT 1,
  `created_at` BIGINT NOT NULL,
  `updated_at` BIGINT NOT NULL,
  `updated_by` VARCHAR(100) NULL,
  PRIMARY KEY (`id`),
  KEY `website_enquiries_product` (`product_id`,`created_at` DESC),
  KEY `website_enquiries_status` (`status`,`created_at` DESC),
  KEY `website_enquiries_created` (`created_at` DESC,`id`),
  UNIQUE KEY `website_enquiries_request_key_uq` (`request_key`),
  UNIQUE KEY `website_enquiries_reference_uq` (`reference`),
  CONSTRAINT `ck_enquiry_status` CHECK (`status` IN ('new','in_progress','closed'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE `enquiry_rate_limits` (
  `key` VARCHAR(64) NOT NULL,
  `count` BIGINT NOT NULL,
  `window_start` BIGINT NOT NULL,
  PRIMARY KEY (`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE `price_updates` (
  `id` VARCHAR(100) NOT NULL,
  `product_id` VARCHAR(100) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `effective_date` DATE NOT NULL,
  `notes` LONGTEXT NOT NULL DEFAULT (''),
  `file_key` VARCHAR(512) NOT NULL,
  `file_name` VARCHAR(160) NOT NULL,
  `file_type` VARCHAR(100) NOT NULL,
  `file_size` BIGINT NOT NULL,
  `published` BIGINT NOT NULL DEFAULT 0,
  `archived_at` BIGINT NULL,
  `revision` BIGINT NOT NULL DEFAULT 1,
  `created_at` BIGINT NOT NULL,
  `updated_at` BIGINT NOT NULL,
  `uploaded_by` VARCHAR(100) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `price_updates_product_date` (`product_id`,`effective_date` DESC,`created_at` DESC),
  CONSTRAINT `fk_price_updates_product_id` FOREIGN KEY (`product_id`) REFERENCES `catalog_products` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE `price_downloads` (
  `id` VARCHAR(100) NOT NULL,
  `request_key` VARCHAR(36) NOT NULL,
  `request_fingerprint` VARCHAR(64) NOT NULL,
  `grant_hash` VARCHAR(64) NOT NULL,
  `visitor_key` VARCHAR(64) NOT NULL,
  `expires_at` BIGINT NOT NULL,
  `price_id` VARCHAR(100) NOT NULL,
  `product_id` VARCHAR(100) NOT NULL,
  `product_name` VARCHAR(255) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `effective_date` DATE NOT NULL,
  `file_name` VARCHAR(160) NOT NULL,
  `mobile` VARCHAR(16) NOT NULL,
  `source_page` VARCHAR(500) NOT NULL,
  `created_at` BIGINT NOT NULL,
  `served_at` BIGINT NULL,
  PRIMARY KEY (`id`),
  KEY `price_downloads_product` (`product_id`,`served_at` DESC),
  KEY `price_downloads_served` (`served_at` DESC,`id`),
  UNIQUE KEY `price_downloads_grant_hash_uq` (`grant_hash`),
  UNIQUE KEY `price_downloads_request_key_uq` (`request_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE `price_download_limits` (
  `key` VARCHAR(64) NOT NULL,
  `count` BIGINT NOT NULL,
  `window_start` BIGINT NOT NULL,
  PRIMARY KEY (`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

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
