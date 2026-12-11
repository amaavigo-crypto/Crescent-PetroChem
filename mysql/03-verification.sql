-- Run after schema and chosen data import. Compare counts to the converter .counts.json.

SELECT VERSION() AS mysql_version, @@collation_database AS database_collation, @@session.sql_mode AS sql_mode;


SELECT 'admin_users' AS table_name, COUNT(*) AS row_count FROM `admin_users`
UNION ALL
SELECT 'admin_sessions' AS table_name, COUNT(*) AS row_count FROM `admin_sessions`
UNION ALL
SELECT 'admin_auth_limits' AS table_name, COUNT(*) AS row_count FROM `admin_auth_limits`
UNION ALL
SELECT 'admin_audit' AS table_name, COUNT(*) AS row_count FROM `admin_audit`
UNION ALL
SELECT 'catalog_products' AS table_name, COUNT(*) AS row_count FROM `catalog_products`
UNION ALL
SELECT 'catalog_grades' AS table_name, COUNT(*) AS row_count FROM `catalog_grades`
UNION ALL
SELECT 'catalog_imports' AS table_name, COUNT(*) AS row_count FROM `catalog_imports`
UNION ALL
SELECT 'website_enquiries' AS table_name, COUNT(*) AS row_count FROM `website_enquiries`
UNION ALL
SELECT 'enquiry_rate_limits' AS table_name, COUNT(*) AS row_count FROM `enquiry_rate_limits`
UNION ALL
SELECT 'price_updates' AS table_name, COUNT(*) AS row_count FROM `price_updates`
UNION ALL
SELECT 'price_downloads' AS table_name, COUNT(*) AS row_count FROM `price_downloads`
UNION ALL
SELECT 'price_download_limits' AS table_name, COUNT(*) AS row_count FROM `price_download_limits`
UNION ALL
SELECT 'annual_reports' AS table_name, COUNT(*) AS row_count FROM `annual_reports`
UNION ALL
SELECT 'annual_report_files' AS table_name, COUNT(*) AS row_count FROM `annual_report_files`
UNION ALL
SELECT 'annual_report_requests' AS table_name, COUNT(*) AS row_count FROM `annual_report_requests`
UNION ALL
SELECT 'annual_report_limits' AS table_name, COUNT(*) AS row_count FROM `annual_report_limits`;

SELECT COUNT(*) AS orphan_grade_products FROM catalog_grades g LEFT JOIN catalog_products p ON p.id=g.product_id WHERE p.id IS NULL;
SELECT COUNT(*) AS orphan_price_products FROM price_updates u LEFT JOIN catalog_products p ON p.id=u.product_id WHERE p.id IS NULL;
SELECT COUNT(*) AS orphan_sessions FROM admin_sessions s LEFT JOIN admin_users u ON u.id=s.user_id WHERE u.id IS NULL;
SELECT COUNT(*) AS invalid_point_arrays FROM catalog_products WHERE NOT JSON_VALID(application_points) OR JSON_TYPE(application_points)<>'ARRAY';
SELECT username COLLATE utf8mb4_0900_as_ci AS folded,COUNT(*) AS n FROM admin_users GROUP BY folded HAVING COUNT(*)>1;
SELECT slug COLLATE utf8mb4_0900_as_ci AS folded,COUNT(*) AS n FROM catalog_products GROUP BY folded HAVING COUNT(*)>1;
SELECT product_id,grade_code COLLATE utf8mb4_0900_as_ci AS folded,COUNT(*) AS n FROM catalog_grades GROUP BY product_id,folded HAVING COUNT(*)>1;
-- Expect zero sessions immediately after the supplied migration. Never export tokens to a report.
SELECT COUNT(*) AS sessions_after_cutover FROM admin_sessions;
-- Verify that the price overview ranking remains compatible with MySQL:
SELECT product_id,title,effective_date,created_at,position_in_product FROM (
 SELECT u.product_id,u.title,u.effective_date,u.created_at,u.id,
 ROW_NUMBER() OVER (PARTITION BY u.product_id ORDER BY u.effective_date DESC,u.created_at DESC,u.id DESC) AS position_in_product
 FROM price_updates u JOIN catalog_products p ON p.id=u.product_id
 WHERE u.published=1 AND u.archived_at IS NULL AND p.published=1 AND p.archived_at IS NULL
) AS ranked WHERE position_in_product<=5 ORDER BY product_id,position_in_product;
-- Annual report integrity: all counts below must be zero.
SELECT COUNT(*) AS annual_file_orphans FROM annual_report_files f LEFT JOIN annual_reports r ON r.id=f.report_id WHERE r.id IS NULL;
SELECT COUNT(*) AS annual_current_file_mismatch FROM annual_reports r LEFT JOIN annual_report_files f ON f.id=r.current_file_id AND f.report_id=r.id WHERE r.current_file_id IS NOT NULL AND f.id IS NULL;
SELECT COUNT(*) AS annual_request_attachment_mismatch FROM annual_report_requests q LEFT JOIN annual_report_files f ON f.id=q.file_id AND f.report_id=q.report_id WHERE f.id IS NULL;
SELECT financial_year,COUNT(*) AS n FROM annual_reports GROUP BY financial_year HAVING COUNT(*)>1;
