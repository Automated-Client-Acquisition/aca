-- Vault secrets the database functions and cron jobs read at call time.
-- Replace each placeholder and run once. Re-running fails on existing
-- names; use vault.update_secret to change a value.

SELECT vault.create_secret('<aca_direct_facebook_publishing>', 'aca_direct_facebook_publishing');
SELECT vault.create_secret('<aca_direct_linkedin_pilot>', 'aca_direct_linkedin_pilot');
SELECT vault.create_secret('<aca_direct_youtube_pilot>', 'aca_direct_youtube_pilot');
SELECT vault.create_secret('<aca_managed_meta_ads>', 'aca_managed_meta_ads');
SELECT vault.create_secret('<aca_managed_meta_operations>', 'aca_managed_meta_operations');
SELECT vault.create_secret('<autoblog_orchestrator_secret>', 'autoblog_orchestrator_secret');
SELECT vault.create_secret('<cron_secret>', 'cron_secret');
SELECT vault.create_secret('<internal_webhook_secret>', 'internal_webhook_secret');
SELECT vault.create_secret('<phish_card_secret>', 'phish_card_secret');
SELECT vault.create_secret('<service_role_key>', 'service_role_key');
SELECT vault.create_secret('<signal_engine_secret>', 'signal_engine_secret');
SELECT vault.create_secret('<signal_engine_url>', 'signal_engine_url');
SELECT vault.create_secret('<skool_webhook_secret>', 'skool_webhook_secret');
SELECT vault.create_secret('<supabase_anon_key>', 'supabase_anon_key');
SELECT vault.create_secret('<supabase_service_role_key>', 'supabase_service_role_key');
SELECT vault.create_secret('<supabase_url>', 'supabase_url');
