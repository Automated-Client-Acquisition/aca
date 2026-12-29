-- Upgrade the November baseline without copying tenant data.
-- Keep retired pool tables for recovery, with client access disabled.
SET check_function_bodies = false;
SET search_path = public, extensions;

DROP INDEX IF EXISTS "public"."crm_conversations_contact_email_no_mailbox_uidx";

DROP TRIGGER IF EXISTS "set_updated_at_lead_pool_company_enrichments" ON public.lead_pool_company_enrichments;

DROP TRIGGER IF EXISTS "set_updated_at_lead_pool_person_enrichments" ON public.lead_pool_person_enrichments;

DROP TRIGGER IF EXISTS "trg_postshiba_rebalance_on_domain_settings" ON public.email_sending_domains;

DROP POLICY IF EXISTS "Anyone can check own pending request" ON public.signup_requests;

DROP POLICY IF EXISTS "Users can delete their org's API access keys" ON public.api_access_keys;

DROP POLICY IF EXISTS "Users can insert their org's API access keys" ON public.api_access_keys;

DROP POLICY IF EXISTS "Users can update their org's API access keys" ON public.api_access_keys;

DROP POLICY IF EXISTS "Users can view their org's API access keys" ON public.api_access_keys;

DROP POLICY IF EXISTS "authenticated can read pool_industries" ON public.pool_industries;

DROP POLICY IF EXISTS "authenticated can read shared verification cache" ON public.pool_email_verifications;

DROP POLICY IF EXISTS "members can view own org pool search log" ON public.list_building_pool_search_log;

DROP POLICY IF EXISTS "org members create pool export jobs" ON public.pool_export_jobs;

DROP POLICY IF EXISTS "org members read pool add jobs" ON public.pool_add_to_list_jobs;

DROP POLICY IF EXISTS "org members read pool export jobs" ON public.pool_export_jobs;

DROP POLICY IF EXISTS "org members write pool add jobs" ON public.pool_add_to_list_jobs;

DROP POLICY IF EXISTS "pool_industries_read" ON public.pool_industries;

DROP POLICY IF EXISTS "public read" ON public.blog_posts;

DROP POLICY IF EXISTS "service role manages pool add jobs" ON public.pool_add_to_list_jobs;

DROP POLICY IF EXISTS "service role manages pool export jobs" ON public.pool_export_jobs;

REVOKE ALL ON FUNCTION "public"."_public_signals_caller_is_admin"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."_public_signals_caller_is_admin"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."abandon_zombie_list_building_jobs"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."abandon_zombie_list_building_jobs"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."acquire_analysis_slot"("p_organization_id" "uuid", "p_slot_key" "text", "p_limit" integer, "p_lease_seconds" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."acquire_analysis_slot"("p_organization_id" "uuid", "p_slot_key" "text", "p_limit" integer, "p_lease_seconds" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."acquire_openrouter_slot"("p_organization_id" "uuid", "p_max_requests" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."acquire_openrouter_slot"("p_organization_id" "uuid", "p_max_requests" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."acquire_webhook_dispatcher_lease"("p_lease" interval) FROM "anon";

REVOKE ALL ON FUNCTION "public"."acquire_webhook_dispatcher_lease"("p_lease" interval) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."add_leads_to_campaign"("p_campaign_id" "uuid", "p_contact_ids" "uuid"[]) FROM "anon";

REVOKE ALL ON FUNCTION "public"."add_public_signal_to_list"("p_signal_id" "uuid", "p_list_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."admin_list_public_signals"("p_limit" integer, "p_offset" integer, "p_search" "text", "p_include_unpublished" boolean) FROM "anon";

REVOKE ALL ON FUNCTION "public"."admin_set_public_signal_published"("p_id" "uuid", "p_published" boolean) FROM "anon";

REVOKE ALL ON FUNCTION "public"."apply_domain_probe_outcome"("p_domain_id" "uuid", "p_outcome" "text", "p_reason" "text", "p_source" "text", "p_rest_days" integer, "p_clean_probes_to_healthy" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."apply_domain_probe_outcome"("p_domain_id" "uuid", "p_outcome" "text", "p_reason" "text", "p_source" "text", "p_rest_days" integer, "p_clean_probes_to_healthy" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."apply_mailbox_metadata_patch"("p_id" "uuid", "p_set" "jsonb", "p_unset" "text"[]) FROM "anon";

REVOKE ALL ON FUNCTION "public"."apply_verification_cache_to_list"("p_list_id" "uuid", "p_org_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."apply_verification_cache_to_list"("p_list_id" "uuid", "p_org_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."apply_verification_cache_to_list"("p_list_id" "uuid", "p_org_id" "uuid") FROM "service_role";

REVOKE ALL ON FUNCTION "public"."approve_signal_review_item"("p_review_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."approve_signup_request"("p_request_id" "uuid", "p_plan_tier" "text", "p_admin_notes" "text") FROM "anon";

REVOKE ALL ON FUNCTION "public"."auth_user_is_org_admin"("org_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."auth_user_is_org_admin"("org_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."auth_user_organization_ids"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."auth_user_organization_ids"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."auto_progress_account_stage"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."auto_progress_account_stage"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."bulk_remove_filtered_list_members"("p_list_id" "uuid", "p_filters" "jsonb") FROM "anon";

REVOKE ALL ON FUNCTION "public"."bulk_remove_list_members"("p_list_id" "uuid", "p_contact_ids" "uuid"[]) FROM "anon";

REVOKE ALL ON FUNCTION "public"."bulk_set_contact_custom_field"("p_organization_id" "uuid", "p_contact_ids" "uuid"[], "p_field_key" "text", "p_field_value" "text") FROM "anon";

REVOKE ALL ON FUNCTION "public"."bulk_update_mailbox_owner"("p_ids" "uuid"[], "p_user_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."bulk_update_mailbox_tags"("p_ids" "uuid"[], "p_tags" "text"[], "p_mode" "text") FROM "anon";

REVOKE ALL ON FUNCTION "public"."bulk_update_mailboxes"("p_ids" "uuid"[], "p_column_updates" "jsonb", "p_metadata_merge" "jsonb") FROM "anon";

REVOKE ALL ON FUNCTION "public"."bump_email_verification_progress"("p_list_id" "uuid", "p_organization_id" "uuid", "p_total" integer, "p_delta_processed" integer, "p_delta_cache_hits" integer, "p_delta_passes" integer, "p_delta_drops" integer, "p_delta_apify" integer, "p_phase" "text") FROM "anon";

REVOKE ALL ON FUNCTION "public"."bump_email_verification_progress"("p_list_id" "uuid", "p_organization_id" "uuid", "p_total" integer, "p_delta_processed" integer, "p_delta_cache_hits" integer, "p_delta_passes" integer, "p_delta_drops" integer, "p_delta_apify" integer, "p_phase" "text") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."can_manage_client_org"("target_org_id" "uuid", "required_roles" "text"[]) FROM "anon";

REVOKE ALL ON FUNCTION "public"."can_user_access_organization"("user_id" "uuid", "org_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."can_user_access_organization"("user_id" "uuid", "org_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."cancel_lb_job_work_items"("p_job_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."cancel_lb_job_work_items"("p_job_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."cancel_lead_list_processing_contacts"("p_list_id" "uuid", "p_contact_ids" "uuid"[]) FROM "anon";

REVOKE ALL ON FUNCTION "public"."cancel_lead_list_processing_run"("p_list_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."check_organization_quota"("p_org_id" "uuid", "p_count" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."check_provisioning_rate_limit"("p_key" "text", "p_limit" integer, "p_window_seconds" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."check_provisioning_rate_limit"("p_key" "text", "p_limit" integer, "p_window_seconds" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."check_unipile_rate_limit"("p_account_id" "uuid", "p_max_per_hour" integer, "p_max_per_day" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."check_unipile_rate_limit"("p_account_id" "uuid", "p_max_per_hour" integer, "p_max_per_day" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."claim_apify_leads_import_job"("p_job_id" "uuid", "p_lock_seconds" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."claim_apify_leads_import_job"("p_job_id" "uuid", "p_lock_seconds" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."claim_contacts_for_moltsets"("p_lead_list_id" "uuid", "p_batch_size" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."claim_contacts_for_moltsets"("p_lead_list_id" "uuid", "p_batch_size" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."claim_contacts_for_quickenrich"("p_lead_list_id" "uuid", "p_batch_size" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."claim_contacts_for_quickenrich"("p_lead_list_id" "uuid", "p_batch_size" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."claim_lb_work_items"("p_worker_id" "text", "p_stage" "text", "p_batch_size" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."claim_lb_work_items"("p_worker_id" "text", "p_stage" "text", "p_batch_size" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."claim_lead_list_processing_items"("p_limit" integer, "p_list_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."claim_lead_list_processing_items"("p_limit" integer, "p_list_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."claim_lead_list_source"("p_source_id" "uuid", "p_lock_seconds" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."claim_lead_list_source"("p_source_id" "uuid", "p_lock_seconds" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."claim_pack_refresh_job"("p_job_id" "uuid", "p_lock_seconds" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."claim_pack_refresh_job"("p_job_id" "uuid", "p_lock_seconds" integer) FROM "authenticated";

REVOKE ALL ON TABLE "public"."pool_add_to_list_jobs" FROM "anon";

REVOKE ALL ON TABLE "public"."pool_add_to_list_jobs" FROM "authenticated";

REVOKE ALL ON TABLE "public"."pool_add_to_list_jobs" FROM "service_role";

REVOKE ALL ON FUNCTION "public"."claim_pool_add_to_list_job"("p_lease_seconds" integer, "p_job_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."claim_pool_add_to_list_job"("p_lease_seconds" integer, "p_job_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."claim_pool_add_to_list_job"("p_lease_seconds" integer, "p_job_id" "uuid") FROM "service_role";

REVOKE ALL ON TABLE "public"."lead_pool_classify_queue" FROM "anon";

REVOKE ALL ON TABLE "public"."lead_pool_classify_queue" FROM "authenticated";

REVOKE ALL ON TABLE "public"."lead_pool_classify_queue" FROM "service_role";

REVOKE ALL ON FUNCTION "public"."claim_pool_classify_batch"("p_limit" integer, "p_lease_seconds" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."claim_pool_classify_batch"("p_limit" integer, "p_lease_seconds" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."claim_pool_classify_batch"("p_limit" integer, "p_lease_seconds" integer) FROM "service_role";

REVOKE ALL ON TABLE "public"."lead_pool_enrich_queue" FROM "anon";

REVOKE ALL ON TABLE "public"."lead_pool_enrich_queue" FROM "authenticated";

REVOKE ALL ON TABLE "public"."lead_pool_enrich_queue" FROM "service_role";

REVOKE ALL ON FUNCTION "public"."claim_pool_enrich_batch"("p_limit" integer, "p_lease_seconds" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."claim_pool_enrich_batch"("p_limit" integer, "p_lease_seconds" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."claim_pool_enrich_batch"("p_limit" integer, "p_lease_seconds" integer) FROM "service_role";

REVOKE ALL ON TABLE "public"."pool_export_jobs" FROM "anon";

REVOKE ALL ON TABLE "public"."pool_export_jobs" FROM "authenticated";

REVOKE ALL ON TABLE "public"."pool_export_jobs" FROM "service_role";

REVOKE ALL ON FUNCTION "public"."claim_pool_export_job"("p_lease_seconds" integer, "p_job_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."claim_pool_export_job"("p_lease_seconds" integer, "p_job_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."claim_pool_export_job"("p_lease_seconds" integer, "p_job_id" "uuid") FROM "service_role";

REVOKE ALL ON FUNCTION "public"."claim_profile_email_items"("p_batch_size" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."claim_profile_email_items"("p_batch_size" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."cleanup_expired_oauth_states"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."cleanup_expired_oauth_states"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."cleanup_expired_web_captures"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."cleanup_expired_web_captures"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."cleanup_old_unipile_job_logs"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."cleanup_old_unipile_job_logs"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."complete_generation_job"("p_job_id" "uuid", "p_status" "text", "p_results" "jsonb", "p_errors" "jsonb", "p_total_tokens" integer, "p_total_cost" numeric, "p_duration_ms" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."complete_generation_job"("p_job_id" "uuid", "p_status" "text", "p_results" "jsonb", "p_errors" "jsonb", "p_total_tokens" integer, "p_total_cost" numeric, "p_duration_ms" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."complete_lb_work_item"("p_item_id" bigint, "p_ok" boolean, "p_err" "text") FROM "anon";

REVOKE ALL ON FUNCTION "public"."complete_lb_work_item"("p_item_id" bigint, "p_ok" boolean, "p_err" "text") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."contact_excluded_by_campaign_history"("p_organization_id" "uuid", "p_campaign_id" "uuid", "p_contact_id" "uuid", "p_exclude_other_campaigns" boolean, "p_exclude_same_sender" boolean, "p_sender_account_ids" "uuid"[]) FROM "anon";

REVOKE ALL ON FUNCTION "public"."contact_excluded_by_campaign_history"("p_organization_id" "uuid", "p_campaign_id" "uuid", "p_contact_id" "uuid", "p_exclude_other_campaigns" boolean, "p_exclude_same_sender" boolean, "p_sender_account_ids" "uuid"[]) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."count_filtered_lead_list_members"("p_list_id" "uuid", "p_filters" "jsonb") FROM "anon";

REVOKE ALL ON FUNCTION "public"."crm_contact_ids_by_custom_field"("p_organization_id" "uuid", "p_field_key" "text", "p_operator" "text", "p_value" "text") FROM "anon";

REVOKE ALL ON FUNCTION "public"."crm_contact_ids_by_custom_question"("p_organization_id" "uuid", "p_question" "text", "p_min_score" numeric) FROM "anon";

REVOKE ALL ON FUNCTION "public"."dpc_record_hard_bounce"("p_org_id" "uuid", "p_domain" "text") FROM "anon";

REVOKE ALL ON FUNCTION "public"."dpc_record_hard_bounce"("p_org_id" "uuid", "p_domain" "text") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."dpc_reset_30d_bounce_window"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."dpc_reset_30d_bounce_window"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."email_analytics_assert_org"("p_org" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."email_analytics_assert_org"("p_org" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."enqueue_lead_list_processing_all"("p_list_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."enqueue_lead_list_processing_contacts"("p_list_id" "uuid", "p_contact_ids" "uuid"[]) FROM "anon";

REVOKE ALL ON FUNCTION "public"."enqueue_pool_classification"("p_domains" "text"[], "p_source" "text", "p_priority" smallint) FROM "anon";

REVOKE ALL ON FUNCTION "public"."enqueue_pool_classification"("p_domains" "text"[], "p_source" "text", "p_priority" smallint) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."enqueue_pool_classification"("p_domains" "text"[], "p_source" "text", "p_priority" smallint) FROM "service_role";

REVOKE ALL ON FUNCTION "public"."enqueue_pool_enrichment"("p_rows" "jsonb", "p_source" "text", "p_priority" smallint, "p_requested_by" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."enqueue_pool_enrichment"("p_rows" "jsonb", "p_source" "text", "p_priority" smallint, "p_requested_by" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."enqueue_pool_enrichment"("p_rows" "jsonb", "p_source" "text", "p_priority" smallint, "p_requested_by" "uuid") FROM "service_role";

REVOKE ALL ON FUNCTION "public"."enrich_pool_contacts_from_rows"("p_org_id" "uuid", "p_rows" "jsonb") FROM "anon";

REVOKE ALL ON FUNCTION "public"."enrich_pool_contacts_from_rows"("p_org_id" "uuid", "p_rows" "jsonb") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."enroll_in_sequence"("p_org_id" "uuid", "p_sequence_id" "uuid", "p_contact_id" "uuid", "p_enrolled_by" "uuid", "p_conversation_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."enroll_smart_list_into_active_campaigns"("p_max_per_campaign" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."enroll_smart_list_into_active_campaigns"("p_max_per_campaign" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."enroll_smart_list_into_active_sequences"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."enroll_smart_list_into_active_sequences"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."exit_sequence_enrollment"("p_enrollment_id" "uuid", "p_reason" "text") FROM "anon";

REVOKE ALL ON FUNCTION "public"."expire_stale_signal_reviews"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."expire_stale_signal_reviews"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."filter_lead_list_member_rows_legacy"("p_list_id" "uuid", "p_filters" "jsonb", "p_limit" integer, "p_offset" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."filter_lead_list_member_rows_legacy"("p_list_id" "uuid", "p_filters" "jsonb", "p_limit" integer, "p_offset" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."filter_lead_list_members"("p_list_id" "uuid", "p_filters" "jsonb", "p_page" integer, "p_page_size" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_admin_action_logs"("p_organization_id" "uuid", "p_action_type" "text", "p_limit" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_agency_clients_with_metrics"("p_agency_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_all_organizations_with_metrics"("p_type_filter" "text", "p_status_filter" "text", "p_plan_filter" "text", "p_search" "text", "p_include_suspended" boolean) FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_branding_by_domain"("p_domain" "text") FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_branding_by_domain"("p_domain" "text") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."get_channel_limits_summary"("p_organization_id" "uuid", "p_date_range_days" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_child_organizations"("parent_org_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_child_organizations"("parent_org_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."get_connections_count_by_account"("p_account_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_connections_count_by_account"("p_account_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."get_contact_ids_by_emails"("p_org" "uuid", "p_emails" "text"[]) FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_contact_ids_by_emails"("p_org" "uuid", "p_emails" "text"[]) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."get_contact_ids_for_list_filter"("p_organization_id" "uuid", "p_in_list_ids" "uuid"[], "p_exclude_list_ids" "uuid"[]) FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_contact_ids_not_in_lists"("p_organization_id" "uuid", "p_exclude_list_ids" "uuid"[]) FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_contact_ids_not_in_lists"("p_organization_id" "uuid", "p_exclude_list_ids" "uuid"[]) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."get_contact_unified_messages"("p_contact_id" "uuid", "p_org_id" "uuid", "p_limit" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_decrypted_api_key"("p_organization_id" "uuid", "p_provider" "text") FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_decrypted_api_key"("p_organization_id" "uuid", "p_provider" "text") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."get_effective_daily_limit"("p_organization_id" "uuid", "p_channel" "public"."crm_channel_type", "p_channel_account_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_email_analytics_daily_trend"("p_org" "uuid", "p_start" timestamp with time zone, "p_end" timestamp with time zone, "p_sequence_id" "uuid", "p_mailbox_id" "uuid", "p_tz" "text") FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_email_analytics_stats"("p_org" "uuid", "p_start" timestamp with time zone, "p_end" timestamp with time zone, "p_prev_start" timestamp with time zone, "p_prev_end" timestamp with time zone, "p_sequence_id" "uuid", "p_mailbox_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_email_reply_leads"("p_org" "uuid", "p_start" timestamp with time zone, "p_end" timestamp with time zone, "p_sequence_id" "uuid", "p_mailbox_id" "uuid", "p_kind" "text", "p_limit" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_email_sequence_mailbox_ids"("p_org" "uuid", "p_sequence_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_email_sequence_performance"("p_org" "uuid", "p_start" timestamp with time zone, "p_end" timestamp with time zone, "p_mailbox_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_filtered_lead_list_member_ids"("p_list_id" "uuid", "p_filters" "jsonb", "p_limit" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_lead_handoffs_by_contacts"("p_org_id" "uuid", "p_contact_ids" "uuid"[], "p_tool_type" "text", "p_connection_id" "uuid", "p_external_campaign_id" "text", "p_status" "text", "p_deletion_status" "text") FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_lead_handoffs_by_contacts"("p_org_id" "uuid", "p_contact_ids" "uuid"[], "p_tool_type" "text", "p_connection_id" "uuid", "p_external_campaign_id" "text", "p_status" "text", "p_deletion_status" "text") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."get_lead_list_ai_analysis_summary"("p_list_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_lead_list_ai_analysis_summary"("p_list_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."get_lead_list_processing_llm_key_status"("p_list_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_lead_list_processing_provider_fairness"("p_list_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_lead_list_processing_provider_status"("p_list_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_lead_list_processing_status"("p_list_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_next_pool_idea"("p_autopilot_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_next_pool_idea"("p_autopilot_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."get_next_pool_idea"("p_autopilot_id" "uuid", "p_blueprint_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_next_pool_idea"("p_autopilot_id" "uuid", "p_blueprint_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."get_or_create_conversation"("p_org_id" "uuid", "p_contact_id" "uuid", "p_channel" "text", "p_channel_account_id" "uuid", "p_external_conversation_id" "text", "p_external_participant_id" "text") FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_or_create_conversation"("p_org_id" "uuid", "p_contact_id" "uuid", "p_channel" "text", "p_channel_account_id" "uuid", "p_external_conversation_id" "text", "p_external_participant_id" "text", "p_mailbox_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_or_create_conversation"("p_org_id" "uuid", "p_contact_id" "uuid", "p_channel" "text", "p_channel_account_id" "uuid", "p_external_conversation_id" "text", "p_external_participant_id" "text", "p_mailbox_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."get_or_create_conversation"("p_org_id" "uuid", "p_contact_id" "uuid", "p_channel" "text", "p_channel_account_id" "uuid", "p_external_conversation_id" "text", "p_external_participant_id" "text", "p_mailbox_id" "uuid") FROM "service_role";

REVOKE ALL ON FUNCTION "public"."get_org_lead_list_workflow_status"("p_org_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_pending_crm_messages"("p_limit" integer, "p_channel" "text") FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_pending_crm_messages"("p_limit" integer, "p_channel" "text") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."get_pending_unipile_messages"("p_limit" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_pending_unipile_messages"("p_limit" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."get_pending_webhook_events"("p_limit" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_pending_webhook_events"("p_limit" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."get_response_time_stats"("p_org_id" "uuid", "p_days" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_signal_companies"("p_subscription_id" "uuid", "p_limit" integer, "p_offset" integer, "p_search" "text", "p_outcome_filter" "text", "p_sort_by" "text", "p_sort_dir" "text") FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_signal_company_detail"("p_subscription_id" "uuid", "p_company_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_signal_funnel"("p_subscription_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_signup_request_stats"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_user_storage_path"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_user_storage_path"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."get_user_video_stats"("p_user_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."get_user_video_stats"("p_user_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."import_pool_rows_to_list"("p_list_id" "uuid", "p_org_id" "uuid", "p_rows" "jsonb") FROM "anon";

REVOKE ALL ON FUNCTION "public"."import_pool_rows_to_list"("p_list_id" "uuid", "p_org_id" "uuid", "p_rows" "jsonb") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."increment_campaign_analytics"("p_organization_id" "uuid", "p_campaign_id" "uuid", "p_account_id" "uuid", "p_metric" "text", "p_value" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."increment_campaign_analytics"("p_organization_id" "uuid", "p_campaign_id" "uuid", "p_account_id" "uuid", "p_metric" "text", "p_value" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."increment_conversation_counters"("p_conversation_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."increment_conversation_counters"("p_conversation_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."increment_csv_import_progress"("p_job_id" "uuid", "p_imported_delta" integer, "p_skipped_delta" integer, "p_failed_delta" integer, "p_rows_delta" integer, "p_progress" integer, "p_is_complete" boolean, "p_skip_reasons_missing" integer, "p_skip_reasons_invalid" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."increment_csv_import_progress"("p_job_id" "uuid", "p_imported_delta" integer, "p_skipped_delta" integer, "p_failed_delta" integer, "p_rows_delta" integer, "p_progress" integer, "p_is_complete" boolean, "p_skip_reasons_missing" integer, "p_skip_reasons_invalid" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."increment_job_progress"("p_job_id" "uuid", "p_increment_completed" boolean, "p_increment_failed" boolean) FROM "anon";

REVOKE ALL ON FUNCTION "public"."increment_job_progress"("p_job_id" "uuid", "p_increment_completed" boolean, "p_increment_failed" boolean) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."increment_job_progress"("p_job_id" "uuid", "p_current_platform" "text", "p_total" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."increment_job_progress"("p_job_id" "uuid", "p_current_platform" "text", "p_total" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."increment_organization_usage"("p_org_id" "uuid", "p_count" integer, "p_cost" numeric) FROM "anon";

REVOKE ALL ON FUNCTION "public"."increment_organization_usage"("p_org_id" "uuid", "p_count" integer, "p_cost" numeric) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."increment_unipile_campaign_stats"("p_campaign_id" "uuid", "p_leads" integer, "p_dms_sent" integer, "p_dms_failed" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."increment_unipile_campaign_stats"("p_campaign_id" "uuid", "p_leads" integer, "p_dms_sent" integer, "p_dms_failed" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."increment_variant_stat"("p_variant_id" "uuid", "p_column" "text") FROM "anon";

REVOKE ALL ON FUNCTION "public"."increment_variant_stat"("p_variant_id" "uuid", "p_column" "text") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."initialize_agency_user_access"("user_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."initialize_agency_user_access"("user_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."initialize_campaign_leads"("p_campaign_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."initialize_campaign_leads"("p_campaign_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."is_sending_domain_sendable"("p_domain_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."is_sending_domain_technically_unusable"("p_domain_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."is_sending_domain_technically_unusable"("p_domain_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."kick_webhook_dispatcher"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."kick_webhook_dispatcher"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."lead_list_member_page"("p_list_id" "uuid", "p_limit" integer, "p_after_added_at" timestamp with time zone, "p_after_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."lead_list_member_page"("p_list_id" "uuid", "p_limit" integer, "p_after_added_at" timestamp with time zone, "p_after_id" "uuid") FROM "authenticated";

REVOKE ALL ON TABLE "public"."pool_email_verifications" FROM "anon";

REVOKE ALL ON TABLE "public"."pool_email_verifications" FROM "authenticated";

REVOKE ALL ON TABLE "public"."pool_email_verifications" FROM "service_role";

REVOKE ALL ON FUNCTION "public"."lookup_email_verifications"("p_hashes_hex" "text"[], "p_stale_cutoff" timestamp with time zone, "p_min_score" integer, "p_apify_only" boolean) FROM "anon";

REVOKE ALL ON FUNCTION "public"."lookup_email_verifications"("p_hashes_hex" "text"[], "p_stale_cutoff" timestamp with time zone, "p_min_score" integer, "p_apify_only" boolean) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."lookup_email_verifications"("p_hashes_hex" "text"[], "p_stale_cutoff" timestamp with time zone, "p_min_score" integer, "p_apify_only" boolean) FROM "service_role";

REVOKE ALL ON FUNCTION "public"."mark_conversation_read"("p_conversation_id" "uuid", "p_user_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."mark_emails_delivered"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."mark_emails_delivered"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."mark_keyword_excluded_conversation"("p_conversation_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."mark_keyword_excluded_conversation"("p_conversation_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."mark_webhook_sent"("p_event_id" "uuid", "p_success" boolean, "p_response_status" integer, "p_response_body" "text", "p_error_message" "text") FROM "anon";

REVOKE ALL ON FUNCTION "public"."mark_webhook_sent"("p_event_id" "uuid", "p_success" boolean, "p_response_status" integer, "p_response_body" "text", "p_error_message" "text") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."merge_conversation_metadata"("p_conversation_id" "uuid", "p_metadata_update" "jsonb") FROM "anon";

REVOKE ALL ON FUNCTION "public"."merge_conversation_metadata"("p_conversation_id" "uuid", "p_metadata_update" "jsonb") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."merge_lead_lists"("p_source_list_ids" "uuid"[], "p_target_list_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."merge_mailbox_metadata"("p_id" "uuid", "p_merge" "jsonb") FROM "anon";

REVOKE ALL ON FUNCTION "public"."merge_mailbox_metadata"("p_id" "uuid", "p_merge" "jsonb") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."merge_mailbox_smtp_credentials"("p_id" "uuid", "p_encrypted" "text") FROM "anon";

REVOKE ALL ON FUNCTION "public"."merge_mailbox_smtp_credentials"("p_id" "uuid", "p_encrypted" "text") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."migrate_linkedin_connections_to_crm"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."migrate_linkedin_connections_to_crm"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."org_listens_for_webhook_event"("p_organization_id" "uuid", "p_events" "text"[]) FROM "anon";

REVOKE ALL ON FUNCTION "public"."org_listens_for_webhook_event"("p_organization_id" "uuid", "p_events" "text"[]) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."pause_lead_list_processing"("p_list_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."preview_eligible_leads_count"("p_lead_list_id" "uuid", "p_exclusion_list_ids" "uuid"[], "p_exclude_other_campaigns" boolean, "p_organization_id" "uuid", "p_campaign_id" "uuid", "p_exclude_same_sender" boolean, "p_sender_account_ids" "uuid"[]) FROM "anon";

REVOKE ALL ON FUNCTION "public"."preview_eligible_leads_count"("p_lead_list_id" "uuid", "p_exclusion_list_ids" "uuid"[], "p_exclude_other_campaigns" boolean, "p_organization_id" "uuid", "p_campaign_id" "uuid", "p_exclude_same_sender" boolean, "p_sender_account_ids" "uuid"[]) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."preview_eligible_leads_count_multi"("p_lead_list_ids" "uuid"[], "p_exclusion_list_ids" "uuid"[], "p_exclude_other_campaigns" boolean, "p_organization_id" "uuid", "p_campaign_id" "uuid", "p_exclude_same_sender" boolean, "p_sender_account_ids" "uuid"[]) FROM "anon";

REVOKE ALL ON FUNCTION "public"."process_channel_stats_refresh_queue"("p_max" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."process_channel_stats_refresh_queue"("p_max" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."process_inbox_keyword_sweep_queue"("p_limit" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."process_inbox_keyword_sweep_queue"("p_limit" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."progress_warmup"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."progress_warmup"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."prune_api_rate_limits"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."prune_api_rate_limits"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."prune_delivery_reconciliation_runs"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."prune_delivery_reconciliation_runs"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."prune_enrichment_provider_request_events"("p_retention" interval) FROM "anon";

REVOKE ALL ON FUNCTION "public"."prune_enrichment_provider_request_events"("p_retention" interval) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."prune_lb_mx_throughput"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."prune_lb_mx_throughput"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."prune_webhook_event_log"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."prune_webhook_event_log"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."queue_webhook_event"("p_organization_id" "uuid", "p_event_type" "text", "p_event_data" "jsonb") FROM "anon";

REVOKE ALL ON FUNCTION "public"."queue_webhook_event"("p_organization_id" "uuid", "p_event_type" "text", "p_event_data" "jsonb") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."reap_lead_list_sources"("p_stale_lock_minutes" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."reap_lead_list_sources"("p_stale_lock_minutes" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."reap_orphaned_sending_emails"("p_grace_minutes" integer, "p_batch_limit" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."reap_orphaned_sending_emails"("p_grace_minutes" integer, "p_batch_limit" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."reap_stranded_email_verifications"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."reap_stranded_email_verifications"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."reap_stuck_autopilot_pool_entries"("p_stuck_minutes" integer, "p_max_attempts" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."reap_stuck_autopilot_pool_entries"("p_stuck_minutes" integer, "p_max_attempts" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."reclaim_stale_lb_work_items"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."reclaim_stale_lb_work_items"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."reclaim_stuck_webhook_events"("p_older_than" interval) FROM "anon";

REVOKE ALL ON FUNCTION "public"."reclaim_stuck_webhook_events"("p_older_than" interval) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."recompute_warmup_day"("p_mailbox_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."recompute_warmup_day"("p_mailbox_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."record_limit_hit"("p_org_id" "uuid", "p_limit_type" "text") FROM "anon";

REVOKE ALL ON FUNCTION "public"."record_limit_hit"("p_org_id" "uuid", "p_limit_type" "text") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."recover_stale_lb_work_items"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."recover_stale_lb_work_items"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."recover_stuck_csv_import_jobs"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."recover_stuck_csv_import_jobs"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."recover_stuck_dm_signals"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."recover_stuck_dm_signals"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."recover_stuck_generations"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."recover_stuck_generations"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."recover_stuck_import_jobs"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."recover_stuck_import_jobs"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."recover_stuck_list_building_jobs"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."recover_stuck_list_building_jobs"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."refresh_all_campaign_metrics"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."refresh_all_campaign_metrics"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."refresh_all_smart_list_counts"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."refresh_all_smart_list_counts"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."refresh_warmup_endpoint_health"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."refresh_warmup_endpoint_health"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."refund_rate_limited_enrichment_request"("p_reservation_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."refund_rate_limited_enrichment_request"("p_reservation_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."reinitialize_campaign_leads"("p_campaign_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."reinitialize_campaign_leads"("p_campaign_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."reject_signup_request"("p_request_id" "uuid", "p_reason" "text") FROM "anon";

REVOKE ALL ON FUNCTION "public"."release_analysis_slot"("p_slot_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."release_analysis_slot"("p_slot_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."release_apify_leads_import_job"("p_job_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."release_apify_leads_import_job"("p_job_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."release_lead_list_source"("p_source_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."release_lead_list_source"("p_source_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."release_pack_refresh_job"("p_job_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."release_pack_refresh_job"("p_job_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."release_pool_classify_batch"("p_domains" "text"[]) FROM "anon";

REVOKE ALL ON FUNCTION "public"."release_pool_classify_batch"("p_domains" "text"[]) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."release_pool_classify_batch"("p_domains" "text"[]) FROM "service_role";

REVOKE ALL ON FUNCTION "public"."release_webhook_dispatcher_lease"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."release_webhook_dispatcher_lease"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."remap_leads_on_sequence_change"("p_campaign_id" "uuid", "p_old_node_ids" "text"[]) FROM "anon";

REVOKE ALL ON FUNCTION "public"."renew_webhook_dispatcher_lease"("p_lease" interval) FROM "anon";

REVOKE ALL ON FUNCTION "public"."renew_webhook_dispatcher_lease"("p_lease" interval) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."report_enrichment_provider_record"("p_organization_id" "uuid", "p_provider" "text", "p_consumed" boolean) FROM "anon";

REVOKE ALL ON FUNCTION "public"."report_enrichment_provider_record"("p_organization_id" "uuid", "p_provider" "text", "p_consumed" boolean) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."reserve_enrichment_provider_request"("p_organization_id" "uuid", "p_provider" "text", "p_requests_per_minute" integer, "p_daily_cap" integer, "p_max_wait_ms" integer, "p_list_id" "uuid", "p_records_per_minute" numeric, "p_max_requests_per_minute" integer, "p_min_find_rate" numeric) FROM "anon";

REVOKE ALL ON FUNCTION "public"."reserve_enrichment_provider_request"("p_organization_id" "uuid", "p_provider" "text", "p_requests_per_minute" integer, "p_daily_cap" integer, "p_max_wait_ms" integer, "p_list_id" "uuid", "p_records_per_minute" numeric, "p_max_requests_per_minute" integer, "p_min_find_rate" numeric) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."reset_daily_usage"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."reset_daily_usage"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."reset_email_verification_progress"("p_list_id" "uuid", "p_organization_id" "uuid", "p_total" integer, "p_phase" "text") FROM "anon";

REVOKE ALL ON FUNCTION "public"."reset_email_verification_progress"("p_list_id" "uuid", "p_organization_id" "uuid", "p_total" integer, "p_phase" "text") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."reset_lead_list_processing_run"("p_list_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."reset_monthly_usage"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."reset_monthly_usage"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."reset_response_time_stats"("p_org_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."restart_canceled_lead_processing_run"("p_list_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."resume_lead_list_processing"("p_list_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."retry_failed_lead_list_processing_run"("p_list_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."retry_transient_lead_processing_failures"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."retry_transient_lead_processing_failures"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."route_lead_list_processing_no_data"("p_list_id" "uuid", "p_destination_type" "text", "p_destination_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."route_lead_list_processing_no_data"("p_list_id" "uuid", "p_destination_type" "text", "p_destination_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."route_lead_list_processing_no_source_data"("p_list_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."scrub_deleted_mailbox_links"("p_mailbox_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."scrub_deleted_mailbox_links"("p_mailbox_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."scrub_disconnected_sender_links"("p_account_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."scrub_disconnected_sender_links"("p_account_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."search_campaign_leads"("p_campaign_id" "uuid", "p_search" "text", "p_status" "text", "p_page" integer, "p_page_size" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."search_campaign_leads"("p_campaign_id" "uuid", "p_search" "text", "p_status" "text", "p_page" integer, "p_page_size" integer, "p_sort_by" "text", "p_sort_dir" "text") FROM "anon";

REVOKE ALL ON FUNCTION "public"."search_crm_contacts"("p_org_id" "uuid", "p_query" "text", "p_limit" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."search_crm_contacts_keyset"("p_org_id" "uuid", "p_query" "text", "p_after_id" "uuid", "p_limit" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."search_inbox_messages"("p_org_id" "uuid", "p_query" "text", "p_limit" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."search_knowledge_chunks"("p_organization_id" "uuid", "p_document_ids" "uuid"[], "p_query_embedding" "public"."vector", "p_limit" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."search_knowledge_chunks"("p_organization_id" "uuid", "p_document_ids" "uuid"[], "p_query_embedding" "public"."vector", "p_limit" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."search_linkedin_connections"("p_organization_id" "uuid", "p_account_id" "uuid", "p_search_query" "text", "p_limit" integer, "p_offset" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."search_linkedin_connections"("p_organization_id" "uuid", "p_account_id" "uuid", "p_search_query" "text", "p_limit" integer, "p_offset" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."search_sequence_enrollments"("p_sequence_id" "uuid", "p_search" "text", "p_status" "text", "p_page" integer, "p_page_size" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."seed_lead_list_processing_items"("p_list_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."seed_lead_list_processing_items"("p_list_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."signal_enrollment_counts"("p_subscription_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."signal_enrollment_counts"("p_subscription_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."stop_sequence_enrollments"("p_sequence_id" "uuid", "p_lead_ids" "uuid"[], "p_reason" "text") FROM "anon";

REVOKE ALL ON FUNCTION "public"."stop_sequence_enrollments"("p_sequence_id" "uuid", "p_lead_ids" "uuid"[], "p_reason" "text") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."suggest_inbox_warmup_keywords"("p_org_id" "uuid", "p_days" integer, "p_min_senders" integer, "p_limit" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."sync_autopilot_pool_from_tags"("p_autopilot_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."sync_job_progress"("p_job_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."sync_job_progress"("p_job_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."sync_linkedin_connection_to_crm"("p_organization_id" "uuid", "p_account_id" "uuid", "p_linkedin_id" "text", "p_linkedin_url" "text", "p_first_name" "text", "p_last_name" "text", "p_full_name" "text", "p_headline" "text", "p_job_title" "text", "p_company" "text", "p_location" "text", "p_profile_picture_url" "text", "p_connected_at" timestamp with time zone, "p_raw_data" "jsonb") FROM "anon";

REVOKE ALL ON FUNCTION "public"."sync_linkedin_connection_to_crm"("p_organization_id" "uuid", "p_account_id" "uuid", "p_linkedin_id" "text", "p_linkedin_url" "text", "p_first_name" "text", "p_last_name" "text", "p_full_name" "text", "p_headline" "text", "p_job_title" "text", "p_company" "text", "p_location" "text", "p_profile_picture_url" "text", "p_connected_at" timestamp with time zone, "p_raw_data" "jsonb") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."sync_signal_crm_contacts_to_public_people"("p_lookback" interval) FROM "anon";

REVOKE ALL ON FUNCTION "public"."sync_signal_crm_contacts_to_public_people"("p_lookback" interval) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."toggle_conversation_favorite"("p_conversation_id" "uuid", "p_is_favorite" boolean) FROM "anon";

REVOKE ALL ON FUNCTION "public"."try_increment_enrichment_daily_usage"("p_organization_id" "uuid", "p_provider" "text", "p_daily_cap" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."try_increment_enrichment_daily_usage"("p_organization_id" "uuid", "p_provider" "text", "p_daily_cap" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."unsnooze_expired_conversations"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."unsnooze_expired_conversations"() FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."update_batch_progress"("p_batch_id" "uuid", "p_completed" integer, "p_total" integer, "p_failed" integer, "p_total_posts" integer) FROM "anon";

REVOKE ALL ON FUNCTION "public"."update_batch_progress"("p_batch_id" "uuid", "p_completed" integer, "p_total" integer, "p_failed" integer, "p_total_posts" integer) FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."update_clip_video"("p_output_id" "uuid", "p_stage_id" "text", "p_scene_number" integer, "p_video_url" "text", "p_status" "text", "p_completed_at" "text", "p_metrics" "jsonb") FROM "anon";

REVOKE ALL ON FUNCTION "public"."update_clip_video"("p_output_id" "uuid", "p_stage_id" "text", "p_scene_number" integer, "p_video_url" "text", "p_status" "text", "p_completed_at" "text", "p_metrics" "jsonb") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."update_conversation_on_message"("p_conversation_id" "uuid", "p_organization_id" "uuid", "p_last_message_preview" "text", "p_direction" "text") FROM "anon";

REVOKE ALL ON FUNCTION "public"."update_conversation_on_message"("p_conversation_id" "uuid", "p_organization_id" "uuid", "p_last_message_preview" "text", "p_direction" "text") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."update_last_used_identity"("p_user_id" "uuid", "p_identity_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."update_last_used_identity"("p_user_id" "uuid", "p_identity_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."update_scene_image"("p_output_id" "uuid", "p_stage_id" "text", "p_scene_number" integer, "p_image_url" "text", "p_status" "text", "p_completed_at" "text", "p_metrics" "jsonb") FROM "anon";

REVOKE ALL ON FUNCTION "public"."update_scene_image"("p_output_id" "uuid", "p_stage_id" "text", "p_scene_number" integer, "p_image_url" "text", "p_status" "text", "p_completed_at" "text", "p_metrics" "jsonb") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."upsert_enrollment_with_cycle"("p_sequence_id" "uuid", "p_lead_id" "uuid", "p_organization_id" "uuid", "p_custom_data" "jsonb", "p_next_send_at" timestamp with time zone, "p_mailbox_id" "uuid") FROM "anon";

REVOKE ALL ON FUNCTION "public"."upsert_enrollment_with_cycle"("p_sequence_id" "uuid", "p_lead_id" "uuid", "p_organization_id" "uuid", "p_custom_data" "jsonb", "p_next_send_at" timestamp with time zone, "p_mailbox_id" "uuid") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."upsert_verified_person"("p" "jsonb") FROM "anon";

REVOKE ALL ON FUNCTION "public"."upsert_verified_person"("p" "jsonb") FROM "authenticated";

REVOKE ALL ON FUNCTION "public"."warmup_today_counts"("p_mailbox_ids" "uuid"[]) FROM "anon";

REVOKE ALL ON FUNCTION "public"."warmup_today_counts"("p_mailbox_ids" "uuid"[]) FROM "authenticated";

REVOKE ALL ON TABLE "public"."lead_pool_company_enrichments" FROM "anon";

REVOKE ALL ON TABLE "public"."lead_pool_company_enrichments" FROM "authenticated";

REVOKE ALL ON TABLE "public"."lead_pool_company_enrichments" FROM "service_role";

REVOKE ALL ON TABLE "public"."lead_pool_person_enrichments" FROM "anon";

REVOKE ALL ON TABLE "public"."lead_pool_person_enrichments" FROM "authenticated";

REVOKE ALL ON TABLE "public"."lead_pool_person_enrichments" FROM "service_role";

REVOKE ALL ON TABLE "public"."list_building_pool_search_log" FROM "anon";

REVOKE ALL ON TABLE "public"."list_building_pool_search_log" FROM "authenticated";

REVOKE ALL ON TABLE "public"."list_building_pool_search_log" FROM "service_role";

REVOKE ALL ON TABLE "public"."pool_industries" FROM "anon";

REVOKE ALL ON TABLE "public"."pool_industries" FROM "authenticated";

REVOKE ALL ON TABLE "public"."pool_industries" FROM "service_role";

DROP POLICY IF EXISTS "Service role can manage knowledge base files" ON storage.objects;

REVOKE ALL ON TABLE "public"."lead_pool_classify_queue" FROM PUBLIC, anon, authenticated;

REVOKE ALL ON TABLE "public"."lead_pool_company_enrichments" FROM PUBLIC, anon, authenticated;

REVOKE ALL ON TABLE "public"."lead_pool_enrich_queue" FROM PUBLIC, anon, authenticated;

REVOKE ALL ON TABLE "public"."lead_pool_person_enrichments" FROM PUBLIC, anon, authenticated;

REVOKE ALL ON TABLE "public"."list_building_pool_search_log" FROM PUBLIC, anon, authenticated;

REVOKE ALL ON TABLE "public"."pool_add_to_list_jobs" FROM PUBLIC, anon, authenticated;

REVOKE ALL ON TABLE "public"."pool_email_verifications" FROM PUBLIC, anon, authenticated;

REVOKE ALL ON TABLE "public"."pool_export_jobs" FROM PUBLIC, anon, authenticated;

REVOKE ALL ON TABLE "public"."pool_industries" FROM PUBLIC, anon, authenticated;

DROP FUNCTION IF EXISTS "public"."apply_verification_cache_to_list"("p_list_id" "uuid", "p_org_id" "uuid");

DROP FUNCTION IF EXISTS "public"."claim_pool_add_to_list_job"("p_lease_seconds" integer, "p_job_id" "uuid");

DROP FUNCTION IF EXISTS "public"."claim_pool_classify_batch"("p_limit" integer, "p_lease_seconds" integer);

DROP FUNCTION IF EXISTS "public"."claim_pool_enrich_batch"("p_limit" integer, "p_lease_seconds" integer);

DROP FUNCTION IF EXISTS "public"."claim_pool_export_job"("p_lease_seconds" integer, "p_job_id" "uuid");

DROP FUNCTION IF EXISTS "public"."enqueue_pool_classification"("p_domains" "text"[], "p_source" "text", "p_priority" smallint);

DROP FUNCTION IF EXISTS "public"."enqueue_pool_enrichment"("p_rows" "jsonb", "p_source" "text", "p_priority" smallint, "p_requested_by" "uuid");

DROP FUNCTION IF EXISTS "public"."get_or_create_conversation"("p_org_id" "uuid", "p_contact_id" "uuid", "p_channel" "text", "p_channel_account_id" "uuid", "p_external_conversation_id" "text", "p_external_participant_id" "text", "p_mailbox_id" "uuid");

DROP FUNCTION IF EXISTS "public"."lookup_email_verifications"("p_hashes_hex" "text"[], "p_stale_cutoff" timestamp with time zone, "p_min_score" integer, "p_apify_only" boolean);

DROP FUNCTION IF EXISTS "public"."release_pool_classify_batch"("p_domains" "text"[]);

CREATE SCHEMA IF NOT EXISTS "aca_magnet_internal";

ALTER SCHEMA "aca_magnet_internal" OWNER TO "postgres";

CREATE SCHEMA IF NOT EXISTS "table_workflow_internal";

ALTER SCHEMA "table_workflow_internal" OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "aca_magnet_internal"."business_days"("t" timestamp with time zone, "days" integer) RETURNS timestamp with time zone
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  select ((t at time zone 'Europe/Paris') + (d * interval '1 day')) at time zone 'Europe/Paris'
  from generate_series(1,14) d
  where to_char((t at time zone 'Europe/Paris') + d * interval '1 day','MM-DD') not in ('01-01','05-01','05-08','07-14','08-15','11-01','11-11','12-25')
    and extract(isodow from (t at time zone 'Europe/Paris') + d * interval '1 day') <= 5
  order by d offset greatest(days-1,0) limit 1
$$;

ALTER FUNCTION "aca_magnet_internal"."business_days"("t" timestamp with time zone, "days" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "aca_magnet_internal"."intent"("t" "text") RETURNS "text"
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $_$
declare s text := lower(trim(coalesce(t,'')));
        flat text := trim(regexp_replace(lower(coalesce(t,'')), '[^[:alnum:] ]+', '', 'g'));
begin
  if s ~ '(unsubscribe|remove me|stop (contacting|messaging|sending)|not interested|no thanks|pas intéress|désinscri|ne me contacte)' then return 'stop'; end if;
  if flat = '' or flat ~ '^(thanks|thank you|thx|ty|cheers|merci|super merci|génial merci|appreciate it|much appreciated|got it|perfect thanks|awesome thanks|thanks a lot|thanks so much|thank you so much|thanks for sharing|thanks for sending( it| this)?|merci beaucoup|merci pour le partage)( [[:alnum:]]{1,20})?$'
     and flat !~ '(price|cost|demo|call|link|help|tarif|appel|lien|how|where|why|when|please|can|could|comment|quand)' then return 'acknowledgement'; end if;
  if s ~ '(out of office|automatic reply|currently away|absence du bureau)' then return 'acknowledgement'; end if;
  if s ~ '(pric(e|ing)|how much|cost|tarif|devis|book (a|the|an)|schedule (a|the)|demo|démo|can we (talk|chat)|[0-9]+ (seats|users)|done.for.you|implement(ed|ation)? for us)' then return 'buyer_signal'; end if;
  if s ~ '(link|lien)' and s ~ '(doesn.t|does not|won.t|can.t|cannot|broken|expired|resend|send it again|ne fonctionne|renvoyer|où)' and s !~ '(price|pricing|sales|demo|démo|book|calendar|calendrier)' then return 'resource_help'; end if;
  if t like '%?%' or s ~ '(^| )(how|where|what|can you|could you|comment|pourquoi|quel)( |$)' then return 'substantive'; end if;
  return 'neutral';
end $_$;

ALTER FUNCTION "aca_magnet_internal"."intent"("t" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "aca_magnet_internal"."manage_thread"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if new.channel='linkedin' and new.ai_enabled is true and exists (
    select 1 from aca_magnet_internal.threads t where t.organization_id=new.organization_id and t.sender_id=new.channel_account_id
      and t.chat_id=new.external_conversation_id and (new.external_participant_id is null or new.external_participant_id=t.recipient_id)
  ) then new.ai_enabled=false; end if;
  return new;
end $$;

ALTER FUNCTION "aca_magnet_internal"."manage_thread"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "aca_magnet_internal"."qualify_gtm"("headline" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $_$
 select case
  when nullif(trim(headline),'') is null then 'unknown'
  when headline ~* '(job seek|looking for (work|a job)|open to work|student|étudiant|internship|stagiaire|(^|[^a-z])intern([^a-z]|$)|recruiter|human resources|talent acquisition|academic)' then 'not_fit'
  when headline ~* '(sales development|head of sales|head of growth|demand gen|chief revenue officer|vp (of )?sales|sales operations|revops|revenue operations|gtm engineer|go.to.market|lead generation|outbound specialist|growth lead|(^|[^a-z])sdr([^a-z]|$)|(^|[^a-z])bdr([^a-z]|$)|directeur commercial|responsable commercial|génération de leads)' then 'fit'
  when headline ~* '(founder|co.founder|ceo|agency owner|managing director|partner|fondateur|dirigeant|gérant|associé)' and headline ~* '(b2b|saas|agency|agence|consulting|consultant|conseil|digital transformation|transformation digitale|lead gen|outbound|client acquisition|acquisition clients)' then 'fit'
  else 'unknown' end
$_$;

ALTER FUNCTION "aca_magnet_internal"."qualify_gtm"("headline" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "aca_magnet_internal"."record_delivery"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare v_conversation uuid;
declare bound boolean := false;
begin
  if new.status <> 'sent' or old.status = 'sent' or new.priority = -1813 or
      nullif(new.message_id,'') is null or nullif(new.chat_id,'') is null or new.sent_at is null then return new; end if;
  if not exists (select 1 from aca_magnet_internal.pilots p join public.unipile_campaigns c on c.id=p.campaign_id
      where p.campaign_id=new.campaign_id and p.organization_id=new.organization_id and c.is_active and new.sent_at>=p.enabled_at and
        (strpos(new.message_text,'https://www.automatedclientacquisition.com/guides/'||p.asset)>0
          or (strpos(new.message_text,new.lead_id::text)>0 and new.message_text ~ 'https://'))) then return new; end if;
  if not exists(select 1 from public.unipile_leads l join public.unipile_accounts a on a.id=l.sender_account_id
      where l.id=new.lead_id and l.campaign_id=new.campaign_id and l.organization_id=new.organization_id
        and l.sender_account_id=new.account_id and l.commenter_id=new.recipient_platform_id
        and a.organization_id=new.organization_id and a.api_version='v2' and a.provider='LINKEDIN' and a.status='active') then return new; end if;
  select c.id into v_conversation from public.crm_conversations c
    where c.organization_id=new.organization_id and c.channel='linkedin' and c.channel_account_id=new.account_id
      and c.external_conversation_id=new.chat_id and (c.external_participant_id is null or c.external_participant_id=new.recipient_platform_id)
    order by c.created_at desc limit 1;
  insert into aca_magnet_internal.threads(lead_id,campaign_id,organization_id,sender_id,recipient_id,chat_id,initial_queue_id,delivered_at,conversation_id)
  values(new.lead_id,new.campaign_id,new.organization_id,new.account_id,new.recipient_platform_id,new.chat_id,new.id,new.sent_at,v_conversation)
  on conflict do nothing returning true into bound;
  if coalesce(bound,false) then
    update public.unipile_leads set ai_conversation_active=false where id=new.lead_id and organization_id=new.organization_id;
    if v_conversation is not null then
      update public.crm_conversations set ai_enabled=false where id=v_conversation and organization_id=new.organization_id and ai_enabled=true;
    end if;
  end if;
  return new;
end $$;

ALTER FUNCTION "aca_magnet_internal"."record_delivery"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "aca_magnet_internal"."run_followups"() RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  t record; m record; k text; label text; payload text; step int; reserved uuid;
  queued int := 0; reviewed int := 0; monitored int := 0;
begin
  if not pg_try_advisory_xact_lock(8416754649411) then return jsonb_build_object('busy',true); end if;
  -- CRM creation can trail the provider acknowledgement. Only bind an exact account/chat.
  update aca_magnet_internal.threads x set conversation_id = (
    select c.id from public.crm_conversations c where c.organization_id=x.organization_id
      and c.channel='linkedin' and c.channel_account_id=x.sender_id and c.external_conversation_id=x.chat_id
      and (c.external_participant_id is null or c.external_participant_id=x.recipient_id)
    order by c.created_at desc limit 1
  ) where x.conversation_id is null and x.delivered_at>now()-interval '30 days';
  update public.crm_conversations c set ai_enabled=false
    from aca_magnet_internal.threads x where x.conversation_id=c.id and c.organization_id=x.organization_id
      and c.channel_account_id=x.sender_id and c.external_conversation_id=x.chat_id and c.ai_enabled=true;
  for t in
    select x.*,p.asset,c.contact_id,q.message_text as original_text,l.commenter_name,
      exists (select 1 from aca_magnet_internal.qualifications f
         where f.lead_id=x.lead_id and f.organization_id=x.organization_id and f.campaign_id=x.campaign_id
         and f.sender_id=x.sender_id and f.recipient_id=x.recipient_id and f.state='fit'
         and f.policy='aca-gtm-v1' and f.observed_at>=x.delivered_at and f.observed_at>now()-interval '30 days') as fit
    from aca_magnet_internal.threads x
    join aca_magnet_internal.pilots p on p.campaign_id=x.campaign_id and p.organization_id=x.organization_id
    join public.unipile_campaigns camp on camp.id=x.campaign_id and camp.is_active
    join public.unipile_leads l on l.id=x.lead_id and l.organization_id=x.organization_id and l.sender_account_id=x.sender_id
    join public.unipile_accounts a on a.id=x.sender_id and a.organization_id=x.organization_id and a.status='active' and a.api_version='v2'
    join public.crm_conversations c on c.id=x.conversation_id and c.channel_account_id=x.sender_id and c.external_conversation_id=x.chat_id and c.organization_id=x.organization_id
    join public.unipile_message_queue q on q.id=x.initial_queue_id and q.status='sent' and nullif(q.message_id,'') is not null
    left join public.crm_contacts co on co.id=c.contact_id and co.organization_id=x.organization_id
    where x.delivered_at>=p.enabled_at and x.delivered_at>now()-interval '30 days' and
        c.human_takeover_at is null and (c.ai_paused_until is null or c.ai_paused_until<=now()) and
        c.status is distinct from 'closed' and l.status not in ('do_not_contact','skipped') and l.ai_handoff_requested is not true
    order by x.delivered_at, x.lead_id
    limit 100
  loop
    monitored := monitored+1;
    select m1.id,m1.content,m1.created_at,m1.external_message_id into m
      from public.crm_messages m1 where m1.organization_id=t.organization_id and m1.conversation_id=t.conversation_id
      and m1.direction='inbound' and m1.created_at>=t.delivered_at order by m1.created_at desc,m1.id desc limit 1;
    if found then
      -- Any actual inbound, including a bare thanks or an emoji, cancels the silence sequence.
      if nullif(m.external_message_id,'') is null then continue; end if;
      k := 'inbound:'||m.external_message_id;
      if exists(select 1 from aca_magnet_internal.actions act where act.lead_id=t.lead_id and act.action_key=k) then continue; end if;
      label := aca_magnet_internal.intent(m.content);
      insert into aca_magnet_internal.actions(lead_id,action_key,intent,source_message_id) values(t.lead_id,k,label,m.id)
        on conflict do nothing;
      if not found then continue; end if;

      if label='stop' then
        update public.unipile_leads set status='do_not_contact',ai_handoff_requested=false,
          ai_handoff_reason='Lead-magnet reply requested no further contact' where id=t.lead_id and organization_id=t.organization_id;
      elsif label in ('buyer_signal','substantive','neutral','resource_help') then
        insert into aca_magnet_internal.conversation_jobs(lead_id,action_key) values(t.lead_id,k) on conflict do nothing;
      end if;
      continue;
    else
      if t.fit is not true then continue; end if;
      if exists(select 1 from public.crm_messages msg where msg.organization_id=t.organization_id and msg.conversation_id=t.conversation_id and
        msg.direction='outbound' and msg.created_at>t.delivered_at and msg.status in ('sent','delivered','read') and msg.sender_type is distinct from 'ai'
        and msg.external_message_id is distinct from (select dm.message_id from public.unipile_message_queue dm where dm.id=t.initial_queue_id)) then continue; end if;
      if not exists(select 1 from aca_magnet_internal.actions act where act.lead_id=t.lead_id and act.action_key='nudge:1') then
        if now()<aca_magnet_internal.business_days(t.delivered_at,2) or now()>aca_magnet_internal.business_days(t.delivered_at,7) then continue; end if;
        step:=1;
      else
        if now()<aca_magnet_internal.business_days(t.delivered_at,5) or
           not exists(select 1 from aca_magnet_internal.actions act join public.unipile_message_queue q2 on q2.id=act.queue_id
             where act.lead_id=t.lead_id and act.action_key='nudge:1' and q2.status='sent' and nullif(q2.message_id,'') is not null
              and q2.sent_at is not null and now()>=aca_magnet_internal.business_days(q2.sent_at,2)) or
           exists(select 1 from aca_magnet_internal.actions act where act.lead_id=t.lead_id and act.action_key='nudge:2')
        then continue; end if;
        step:=2;
      end if;
      k:='nudge:'||step::text;
      payload:=case
        when t.asset='claude' and step=1 then 'Quick tip for the Claude Code kit: try the research skill on one real prospect before wiring up the rest. What part of your acquisition process would you want it to take off your plate first?'
        when t.asset='claude' then 'One last tip from the Claude Code kit: review one generated message against the actual prospect before you automate anything. It’s a quick way to catch generic copy. Hope the kit helps.'
        when step=1 then 'A quick way to use the Astra playbook: pick one buyer segment and one public buying signal, then try the three-step sequence on that small list. Which signal would be useful for your team?'
        else 'One last Astra tip: check whether the signal gives you a real reason to reach out before you add more agents. A smaller list with a clear reason beats a bigger one with none. Hope the playbook helps.'
      end;
      insert into aca_magnet_internal.actions(lead_id,action_key,intent) values(t.lead_id,k,'silence_nudge')
         on conflict do nothing;
      if not found then continue; end if;
    end if;
    -- The normal ACA LinkedIn queue enforces sender limits and the worker rechecks the thread before sending.
    reserved:=gen_random_uuid();
    update aca_magnet_internal.actions set queue_id=reserved where lead_id=t.lead_id and action_key=k;
    insert into public.unipile_message_queue(id,organization_id,lead_id,account_id,campaign_id,recipient_platform_id,recipient_name,message_text,scheduled_for,priority,status,max_attempts,chat_id)
    values(reserved,t.organization_id,t.lead_id,t.sender_id,t.campaign_id,t.recipient_id,t.commenter_name,payload,now()+interval '60 seconds',-1813,'pending',2,t.chat_id);
    queued:=queued+1;
    if queued>=4 then exit; end if;
  end loop;
  return jsonb_build_object('monitored',monitored,'queued',queued,'handed_off',reviewed);
end $$;

ALTER FUNCTION "aca_magnet_internal"."run_followups"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."aca_claim_magnet_conversation"() RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare j record; info record; history jsonb;
begin
  update aca_magnet_internal.conversation_jobs set state=case when attempts>=2 then 'handoff' else 'queued' end
  where state='working' and claimed_at<now()-interval '10 minutes';
  select x.* into j from aca_magnet_internal.conversation_jobs x
  where x.state='queued' order by x.created_at,x.id for update skip locked limit 1;
  if not found then return null; end if;
  select t.lead_id,t.organization_id,t.conversation_id,t.delivered_at,p.asset,a.source_message_id,l.ai_handoff_requested,l.status as lead_status,c.human_takeover_at,c.ai_paused_until,c.status as conversation_status
    into info
  from aca_magnet_internal.threads t join aca_magnet_internal.pilots p on p.campaign_id=t.campaign_id and p.organization_id=t.organization_id
  join aca_magnet_internal.actions a on a.lead_id=t.lead_id and a.action_key=j.action_key
  join public.unipile_leads l on l.id=t.lead_id and l.organization_id=t.organization_id
  join public.crm_conversations c on c.id=t.conversation_id and c.organization_id=t.organization_id and c.external_conversation_id=t.chat_id and c.channel_account_id=t.sender_id
  where t.lead_id=j.lead_id;
  if not found or info.human_takeover_at is not null or info.ai_paused_until>now()
    or info.conversation_status='closed' or info.ai_handoff_requested or info.lead_status in ('skipped','do_not_contact') or
    info.source_message_id is distinct from (
      select m.id from public.crm_messages m where m.conversation_id=info.conversation_id and m.organization_id=info.organization_id
      and m.direction='inbound' and m.created_at>=info.delivered_at order by m.created_at desc,m.id desc limit 1
    ) then
    update aca_magnet_internal.conversation_jobs set state='stale' where id=j.id;
    return jsonb_build_object('skipped',true);
  end if;
  select jsonb_agg(jsonb_build_object('role',case when h.direction='inbound' then 'prospect' else 'aca' end,'text',left(h.content,1000)) order by h.created_at,h.id)
   into history from (select m.id,m.direction,m.content,m.created_at from public.crm_messages m
     where m.organization_id=info.organization_id and m.conversation_id=info.conversation_id and m.created_at>=info.delivered_at-interval '60 seconds'
     and (m.direction='inbound' or m.status in ('sent','delivered','read')) and nullif(m.content,'') is not null
     order by m.created_at desc,m.id desc limit 12) h;
  update aca_magnet_internal.conversation_jobs set state='working',claimed_at=now(),attempts=attempts+1 where id=j.id;
  return jsonb_build_object('id',j.id,'organization_id',info.organization_id,'asset',info.asset,'history',coalesce(history,'[]'::jsonb));
end $$;

ALTER FUNCTION "public"."aca_claim_magnet_conversation"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."aca_claim_magnet_qualification"("p_organization_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare t record; token uuid:=gen_random_uuid();
begin
 if not pg_try_advisory_xact_lock(8416754649412) then return null; end if;
 select x.lead_id,x.organization_id,x.campaign_id,x.sender_id,x.recipient_id into t
 from aca_magnet_internal.threads x
 join aca_magnet_internal.pilots p on p.campaign_id=x.campaign_id and p.organization_id=x.organization_id
 join public.unipile_campaigns camp on camp.id=x.campaign_id and camp.organization_id=x.organization_id and camp.is_active
 join public.unipile_leads l on l.id=x.lead_id and l.organization_id=x.organization_id and l.campaign_id=x.campaign_id and l.sender_account_id=x.sender_id and l.commenter_id=x.recipient_id
 join public.unipile_accounts a on a.id=x.sender_id and a.organization_id=x.organization_id and a.status='active' and a.api_version='v2'
 join public.crm_conversations c on c.id=x.conversation_id and c.organization_id=x.organization_id and c.channel_account_id=x.sender_id and c.external_conversation_id=x.chat_id and (c.external_participant_id is null or c.external_participant_id=x.recipient_id)
 join public.unipile_message_queue q on q.id=x.initial_queue_id and q.lead_id=x.lead_id and q.organization_id=x.organization_id and q.account_id=x.sender_id and q.campaign_id=x.campaign_id and q.recipient_platform_id=x.recipient_id and q.status='sent' and q.sent_at is not null and nullif(q.message_id,'') is not null
 left join aca_magnet_internal.qualifications f on f.lead_id=x.lead_id
 where x.organization_id=p_organization_id and p.asset in ('claude','astra') and x.delivered_at>=p.enabled_at and x.delivered_at>now()-interval '30 days'
 and now()<=aca_magnet_internal.business_days(x.delivered_at,7) and x.recipient_id like 'ACo%'
 and c.human_takeover_at is null and c.status is distinct from 'closed' and (c.ai_paused_until is null or c.ai_paused_until<=now())
 and l.status not in ('do_not_contact','skipped') and l.ai_handoff_requested is not true
 and not exists(select 1 from public.crm_messages m where m.conversation_id=c.id and m.organization_id=x.organization_id and
     ((m.direction='inbound' and m.created_at>=x.delivered_at) or (m.direction='outbound' and m.created_at>x.delivered_at and m.status in ('sent','delivered','read') and m.sender_type is distinct from 'ai' and m.external_message_id is distinct from q.message_id)))
 and not exists(select 1 from aca_magnet_internal.actions act where act.lead_id=x.lead_id and act.action_key='nudge:1')
 and (f.lead_id is null or (f.state in ('checking','retry') and f.attempts<2 and f.next_attempt_at<=now()))
 and not exists(select 1 from aca_magnet_internal.qualifications z where z.sender_id=x.sender_id and z.claimed_at>now()-interval '30 minutes')
 and (select coalesce(sum(z.attempts),0) from aca_magnet_internal.qualifications z where z.sender_id=x.sender_id and z.claimed_at>now()-interval '24 hours')<8
 and case when coalesce(a.metadata->>'v2_profile_reads_paused_until','') ~ '^\d{4}-\d{2}-\d{2}T' then (a.metadata->>'v2_profile_reads_paused_until')::timestamptz<=now() else true end
 order by x.delivered_at,x.lead_id limit 1;
 if not found then return null; end if;
 insert into aca_magnet_internal.qualifications(lead_id,organization_id,campaign_id,sender_id,recipient_id,state,attempts,claimed_at,claim_id,next_attempt_at)
 values(t.lead_id,t.organization_id,t.campaign_id,t.sender_id,t.recipient_id,'checking',1,now(),token,now()+interval '60 minutes')
 on conflict(lead_id) do update set state='checking',attempts=aca_magnet_internal.qualifications.attempts+1,claimed_at=now(),claim_id=token,next_attempt_at=now()+interval '60 minutes'
 where aca_magnet_internal.qualifications.organization_id=excluded.organization_id and aca_magnet_internal.qualifications.campaign_id=excluded.campaign_id and aca_magnet_internal.qualifications.sender_id=excluded.sender_id and aca_magnet_internal.qualifications.recipient_id=excluded.recipient_id;
 if not found then return null; end if;
 return to_jsonb(t)||jsonb_build_object('claim_id',token);
end $$;

ALTER FUNCTION "public"."aca_claim_magnet_qualification"("p_organization_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."aca_finish_magnet_conversation"("p_job_id" "uuid", "p_outcome" "text", "p_reply" "text" DEFAULT NULL::"text") RETURNS "text"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare j record; t record; inbound_at timestamptz; reserved uuid; current_intent text;
begin
  select * into j from aca_magnet_internal.conversation_jobs where id=p_job_id and state='working' for update;
  if not found then return 'already_resolved'; end if;
  select th.*,p.asset,a.source_message_id,a.intent,c.human_takeover_at,c.ai_paused_until,c.status as conversation_status,l.commenter_name,l.status as lead_status,l.ai_handoff_requested
   into t from aca_magnet_internal.threads th join aca_magnet_internal.pilots p on p.campaign_id=th.campaign_id and p.organization_id=th.organization_id
   join aca_magnet_internal.actions a on a.lead_id=th.lead_id and a.action_key=j.action_key
   join public.crm_conversations c on c.id=th.conversation_id and c.organization_id=th.organization_id and c.external_conversation_id=th.chat_id and c.channel_account_id=th.sender_id
   join public.unipile_leads l on l.id=th.lead_id and l.organization_id=th.organization_id
   join public.unipile_campaigns camp on camp.id=th.campaign_id and camp.is_active
   join public.unipile_accounts s on s.id=th.sender_id and s.api_version='v2' and s.status='active' and s.organization_id=th.organization_id
   where th.lead_id=j.lead_id;
  if not found or t.human_takeover_at is not null or t.ai_paused_until>now()
    or t.conversation_status='closed' or t.ai_handoff_requested or t.lead_status in ('skipped','do_not_contact') then
    update aca_magnet_internal.conversation_jobs set state='stale' where id=j.id;
    return 'stale';
  end if;
  select m.created_at,aca_magnet_internal.intent(m.content) into inbound_at,current_intent
   from public.crm_messages m where m.id=t.source_message_id and m.conversation_id=t.conversation_id and m.organization_id=t.organization_id and m.direction='inbound';
  if not found or current_intent in ('stop','acknowledgement') or
    exists(select 1 from public.crm_messages m where m.conversation_id=t.conversation_id and m.organization_id=t.organization_id
       and ((m.direction='inbound' and (m.created_at,m.id)>(inbound_at,t.source_message_id))
        or (m.direction='outbound' and m.created_at>inbound_at and m.status in ('sent','delivered','read') and m.sender_type is distinct from 'ai'))) then
    update aca_magnet_internal.conversation_jobs set state='stale' where id=j.id;
    return 'stale';
  end if;
  if p_outcome='retry' and j.attempts<2 then
    update aca_magnet_internal.conversation_jobs set state='queued',claimed_at=null where id=j.id;
    return 'retry_later';
  end if;
  if p_outcome='ignore' then
    update aca_magnet_internal.conversation_jobs set state='ignored' where id=j.id;
    return 'ignored';
  end if;
  if p_outcome is distinct from 'reply' or p_reply ~* '(lead-magnet-gate|automatedclientacquisition\.com/guides/)' or length(trim(coalesce(p_reply,''))) not between 2 and 480 or
    exists(select 1 from regexp_matches(p_reply,'(https?://[^[:space:]<>]+)','gi') url where url[1] not in (
       'https://www.automatedclientacquisition.com','https://www.automatedclientacquisition.com/pricing',
       'https://www.automatedclientacquisition.com/book'
    )) or
    (select count(*) from aca_magnet_internal.conversation_jobs older where older.lead_id=t.lead_id and older.state='sent_to_queue')>=6 then
    update public.unipile_leads set ai_handoff_requested=true,ai_handoff_reason='Lead-magnet reply needs a human answer. Review the latest LinkedIn message.'
    where id=t.lead_id and organization_id=t.organization_id;
    update aca_magnet_internal.conversation_jobs set state='handoff' where id=j.id;
    return 'handoff';
  end if;
  reserved:=j.id;
  update aca_magnet_internal.actions set queue_id=reserved where lead_id=t.lead_id and action_key=j.action_key and queue_id is null;
  if not found then return 'already_resolved'; end if;
  insert into public.unipile_message_queue(id,organization_id,lead_id,account_id,campaign_id,recipient_platform_id,recipient_name,message_text,scheduled_for,priority,status,max_attempts,chat_id)
  values(reserved,t.organization_id,t.lead_id,t.sender_id,t.campaign_id,t.recipient_id,t.commenter_name,trim(p_reply),now()+interval '30 seconds',-1813,'pending',2,t.chat_id);
  update aca_magnet_internal.conversation_jobs set state='sent_to_queue' where id=j.id;
  return 'queued_reply';
end $$;

ALTER FUNCTION "public"."aca_finish_magnet_conversation"("p_job_id" "uuid", "p_outcome" "text", "p_reply" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."aca_finish_magnet_qualification"("p_lead" "uuid", "p_claim" "uuid", "p_profile_id" "text", "p_headline" "text", "p_outcome" "text") RETURNS "text"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare f aca_magnet_internal.qualifications%rowtype; result text;
begin
 select * into f from aca_magnet_internal.qualifications where lead_id=p_lead and claim_id=p_claim and state='checking' for update;
 if not found then return 'stale'; end if;
 if not exists(select 1 from aca_magnet_internal.threads t join public.unipile_leads l on l.id=t.lead_id
   where t.lead_id=f.lead_id and t.organization_id=f.organization_id and t.campaign_id=f.campaign_id and t.sender_id=f.sender_id and t.recipient_id=f.recipient_id
    and l.organization_id=f.organization_id and l.sender_account_id=f.sender_id and l.commenter_id=f.recipient_id) then return 'stale'; end if;
 if p_outcome='retry' then result:=case when f.attempts<2 then 'retry' else 'unknown' end;
 elsif p_outcome='profile' and p_profile_id=f.recipient_id then result:=aca_magnet_internal.qualify_gtm(left(p_headline,500));
 else result:='unknown'; end if;
 update aca_magnet_internal.qualifications set state=result,
  source=case when p_outcome='profile' and p_profile_id=f.recipient_id then 'unipile_v2_exact_profile' else null end,
  evidence=case when p_outcome='profile' and p_profile_id=f.recipient_id then left(p_headline,500) else null end,
  observed_at=case when p_outcome='profile' and p_profile_id=f.recipient_id then now() else null end,
  next_attempt_at=case when result='retry' then now()+interval '2 hours' else null end
 where lead_id=p_lead and claim_id=p_claim;
 return result;
end $$;

ALTER FUNCTION "public"."aca_finish_magnet_qualification"("p_lead" "uuid", "p_claim" "uuid", "p_profile_id" "text", "p_headline" "text", "p_outcome" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."aca_magnet_followup_dispatch_allowed"("p_queue_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
 select exists(
  select 1 from aca_magnet_internal.actions a join aca_magnet_internal.threads t using(lead_id)
  join public.unipile_leads l on l.id=t.lead_id
  join public.unipile_message_queue q on q.id=a.queue_id
  join public.crm_conversations c on c.id=t.conversation_id
  where q.id=p_queue_id and q.priority=-1813 and a.intent is distinct from 'resource_help_legacy' and q.organization_id=t.organization_id and q.account_id=t.sender_id
    and q.recipient_platform_id=t.recipient_id and c.organization_id=t.organization_id and c.channel_account_id=t.sender_id
    and c.external_conversation_id=t.chat_id and c.status is distinct from 'closed' and c.human_takeover_at is null and (c.ai_paused_until is null or c.ai_paused_until<=now())
    and (a.intent is distinct from 'silence_nudge' or exists (select 1 from aca_magnet_internal.qualifications f
      where f.lead_id=t.lead_id and f.organization_id=t.organization_id and f.campaign_id=t.campaign_id
      and f.sender_id=t.sender_id and f.recipient_id=t.recipient_id and f.state='fit'
      and f.policy='aca-gtm-v1' and f.observed_at>=t.delivered_at and f.observed_at>now()-interval '30 days'))
    and l.ai_handoff_requested is not true and l.status not in ('do_not_contact','skipped')
    and not exists(select 1 from aca_magnet_internal.actions stop where stop.lead_id=t.lead_id and (stop.intent='stop' or (a.source_message_id is null and stop.intent='buyer_signal')))
    and not exists(select 1 from public.crm_messages m where m.conversation_id=c.id and m.organization_id=t.organization_id and
      ((a.source_message_id is null and m.direction='inbound' and m.created_at>=t.delivered_at) or
       (m.created_at>=a.created_at and (m.direction='inbound' or
          (m.direction='outbound' and m.status in ('sent','delivered','read') and m.sender_type is distinct from 'ai')))))
 )
$$;

ALTER FUNCTION "public"."aca_magnet_followup_dispatch_allowed"("p_queue_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."aca_magnet_followup_manages_lead"("p_lead_id" "uuid", "p_organization_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
 select exists (select 1 from aca_magnet_internal.threads t where t.lead_id=p_lead_id and t.organization_id=p_organization_id)
$$;

ALTER FUNCTION "public"."aca_magnet_followup_manages_lead"("p_lead_id" "uuid", "p_organization_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."aca_v2_magnet_connection_transition"("p_action" "text", "p_org" "uuid", "p_lead" "uuid", "p_sender" "uuid", "p_member" "text", "p_source" "text" DEFAULT NULL::"text", "p_evidence_at" timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS boolean
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $_$
declare
  q public.unipile_message_queue%rowtype;
  l public.unipile_leads%rowtype;
  c public.unipile_campaigns%rowtype;
  payload text;
  preflight_error constant text := 'LinkedIn recipient could not be verified as first-degree on this sending account.';
  waiting_marker constant text := 'Awaiting verified LinkedIn connection (preflight only)';
begin
  if p_action is null or p_action not in ('hold','adopt','resume') or p_org is null or p_lead is null or p_sender is null or nullif(p_member,'') is null then return false; end if;
  select * into q from public.unipile_message_queue where id=p_lead and lead_id=p_lead and organization_id=p_org and account_id=p_sender and recipient_platform_id=p_member for update;
  if not found or q.sent_at is not null or nullif(q.message_id,'') is not null or nullif(q.chat_id,'') is not null or q.last_attempt_at is null then return false; end if;
  select * into l from public.unipile_leads where id=p_lead and organization_id=p_org and sender_account_id=p_sender and commenter_id=p_member and campaign_id=q.campaign_id for update;
  if not found or l.comment_replied_at is null or l.dm_sent_at is not null or l.dm_delivered_at is not null or l.dm_read_at is not null or l.replied_at is not null or nullif(l.dm_message_id,'') is not null or nullif(l.dm_chat_id,'') is not null or l.ai_handoff_requested is true or l.lead_intent is not null then return false; end if;
  select * into c from public.unipile_campaigns where id=l.campaign_id and organization_id=p_org and is_active and auto_send_on_connection;
  if not found or nullif(trim(c.landing_page_url),'') is not null or c.lead_magnet_url is null or c.lead_magnet_url !~ '^https://www\.automatedclientacquisition\.com/guides/[a-z0-9-]+$' then return false; end if;
  if not exists(select 1 from public.unipile_accounts a where a.id=p_sender and a.organization_id=p_org and a.api_version='v2' and a.provider='LINKEDIN' and a.status='active') then return false; end if;
  if not exists(select 1 from public.unipile_monitored_posts p where p.id=l.post_id and p.organization_id=p_org and p.campaign_id=l.campaign_id and (p.linkedin_page_id is null or p.source_account_id=p_sender)) then return false; end if;
  if exists(select 1 from public.unipile_message_queue x where x.organization_id=p_org and x.lead_id=p_lead and x.id<>q.id) then return false; end if;
  if l.crm_contact_id is not null and not exists(select 1 from public.crm_contacts cc where cc.id=l.crm_contact_id and cc.organization_id=p_org and cc.status='active') then return false; end if;
  if exists(select 1 from public.crm_conversations cv where cv.organization_id=p_org and cv.channel='linkedin' and (cv.id=l.crm_conversation_id or cv.contact_id=l.crm_contact_id) and (cv.human_takeover_at is not null or cv.has_inbound_message or cv.has_outbound_message)) then return false; end if;
  payload := q.message_text;
  if p_action='adopt' then
    -- Historical adoption is only the exact known preflight error, never a provider response or timeout.
    if q.status<>'failed' or q.error_message is distinct from preflight_error or l.status<>'dm_failed' then return false; end if;
    payload := replace(payload, ((SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'supabase_url') || '/functions/v1/lead-magnet-gate?lead_id=')||p_lead::text,c.lead_magnet_url);
  elsif p_action='hold' then
    if q.status<>'processing' or l.status not in ('pending','delivering','awaiting_connection','comment_replied') then return false; end if;
  else
    if q.status<>'failed' or q.error_message is distinct from waiting_marker or l.status<>'awaiting_connection' or l.dm_error is distinct from waiting_marker
       or p_source is null or p_source not in ('auto_accept','v2_profile','webhook') or p_evidence_at is null or p_evidence_at <= q.last_attempt_at
       or p_evidence_at < now()-interval '10 minutes' or p_evidence_at>now()+interval '1 minute' then return false; end if;
  end if;
  if payload is null or strpos(payload,c.lead_magnet_url)=0 or strpos(payload,'lead-magnet-gate')>0 then return false; end if;
  if p_action in ('hold','adopt') then
    update public.unipile_message_queue set status='failed',error_message=waiting_marker,message_text=payload,updated_at=now() where id=q.id;
    update public.unipile_leads set status='awaiting_connection',is_connected=false,connection_source=null,connection_detected_at=null,connection_checked_at=now(),dm_error=waiting_marker,updated_at=now() where id=l.id;
  else
    -- Keep attempts and last-attempt timestamp. Use the existing canary priority to exclude ambiguous crash resets and non-rate-limit retries.
    update public.unipile_message_queue set status='pending',error_message=null,priority=-1797,max_attempts=greatest(coalesce(max_attempts,1),attempts+3),scheduled_for=greatest(scheduled_for,now()+make_interval(secs=>greatest(coalesce(c.dm_delay_seconds,10),10))),updated_at=now() where id=q.id;
    update public.unipile_leads set status='pending',is_connected=true,connection_source=p_source,connection_detected_at=p_evidence_at,connection_checked_at=p_evidence_at,dm_error=null,updated_at=now() where id=l.id;
  end if;
  return true;
end;
$_$;

ALTER FUNCTION "public"."aca_v2_magnet_connection_transition"("p_action" "text", "p_org" "uuid", "p_lead" "uuid", "p_sender" "uuid", "p_member" "text", "p_source" "text", "p_evidence_at" timestamp with time zone) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."add_leads_to_campaign"("p_campaign_id" "uuid", "p_contact_ids" "uuid"[]) RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_added INTEGER := 0;
  v_org uuid;
BEGIN
  SELECT organization_id INTO v_org FROM linkedin_campaigns WHERE id = p_campaign_id;
  IF v_org IS NULL THEN
    RAISE EXCEPTION 'Automation not found' USING ERRCODE = 'P0002';
  END IF;
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND public.get_user_org_role(auth.uid(), v_org) IS NULL THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;

  -- Disable per-row metrics trigger during bulk insert
  ALTER TABLE campaign_lead_progress DISABLE TRIGGER trg_update_campaign_metrics;

  INSERT INTO campaign_lead_progress (
    campaign_id, contact_id, status, current_node_id, next_action_at,
    variation_index, is_test_contact, created_at, updated_at
  )
  SELECT
    p_campaign_id, c.id, 'pending', NULL, NOW(),
    (ROW_NUMBER() OVER () % 2)::INTEGER, false, NOW(), NOW()
  FROM unnest(p_contact_ids) AS cid
  JOIN crm_contacts c ON c.id = cid AND c.organization_id = v_org
  WHERE NOT EXISTS (
    SELECT 1 FROM campaign_lead_progress clp
    WHERE clp.campaign_id = p_campaign_id
      AND clp.contact_id = c.id
  );

  GET DIAGNOSTICS v_added = ROW_COUNT;

  -- Re-enable the trigger
  ALTER TABLE campaign_lead_progress ENABLE TRIGGER trg_update_campaign_metrics;

  -- Update campaign total_leads count once
  UPDATE linkedin_campaigns
  SET
    total_leads = (
      SELECT COUNT(*) FROM campaign_lead_progress
      WHERE campaign_id = p_campaign_id
    ),
    updated_at = NOW()
  WHERE id = p_campaign_id;

  RETURN v_added;
END;
$$;

CREATE OR REPLACE FUNCTION "public"."admit_campaign_trigger_event"("p_event_id" "uuid", "p_enroll" boolean DEFAULT false) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $_$
DECLARE
  e campaign_trigger_events%ROWTYPE;
  c linkedin_campaigns%ROWTYPE;
  person crm_contacts%ROWTYPE;
  rule jsonb;
  eligible uuid[];
  list_ids uuid[];
  start_id text;
  progress_id uuid;
  bound_account uuid;
  channel_sender_ids uuid[];
  history_sender_ids uuid[];
  confirmed_connection boolean := false;
  conversation_id uuid;
  source_list_id uuid;
  source_member_id uuid;
  reply_at timestamptz;
BEGIN
  SELECT * INTO e FROM campaign_trigger_events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND OR e.status <> 'processing' THEN RETURN jsonb_build_object('allowed',false,'reason','Event is not processing'); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(e.organization_id::text || ':' || e.contact_id::text,0));
  SELECT * INTO c FROM linkedin_campaigns WHERE id = e.campaign_id AND organization_id = e.organization_id FOR SHARE;
  IF NOT FOUND OR c.status <> 'active' THEN RETURN jsonb_build_object('allowed',false,'reason','Campaign is not active'); END IF;
  SELECT value INTO rule FROM jsonb_array_elements(c.entry_triggers) WHERE value->>'id' = e.trigger_id AND value->>'enabled' = 'true' LIMIT 1;
  IF rule IS NULL OR rule <> e.trigger_snapshot THEN RETURN jsonb_build_object('allowed',false,'reason','Trigger was changed or disabled'); END IF;
  SELECT * INTO person FROM crm_contacts WHERE id = e.contact_id AND organization_id = e.organization_id FOR SHARE;
  IF NOT FOUND THEN RETURN jsonb_build_object('allowed',false,'reason','Contact is outside this organization'); END IF;
  IF e.event_type = 'list_member_added' THEN
    IF rule->>'type' IS DISTINCT FROM 'list_member_added'
      OR rule->>'channel' IS DISTINCT FROM 'any'
      OR rule->'accountIds' IS DISTINCT FROM '[]'::jsonb
      OR jsonb_typeof(rule->'listIds') IS DISTINCT FROM 'array'
      OR e.context->>'native' IS DISTINCT FROM 'true'
      OR e.account_id IS NOT NULL OR e.channel IS NOT NULL
      OR coalesce(e.context->>'listId','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      OR coalesce(e.context->>'memberId','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN
      RETURN jsonb_build_object('allowed',false,'reason','List addition source is invalid');
    END IF;
    IF jsonb_array_length(rule->'listIds') NOT BETWEEN 1 AND 100 OR EXISTS (
      SELECT 1 FROM jsonb_array_elements(rule->'listIds') chosen
      WHERE jsonb_typeof(chosen) <> 'string' OR coalesce(chosen #>> '{}','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    ) THEN RETURN jsonb_build_object('allowed',false,'reason','Selected lead lists are invalid'); END IF;
    source_list_id := (e.context->>'listId')::uuid;
    source_member_id := (e.context->>'memberId')::uuid;
    IF e.source_event_id IS DISTINCT FROM 'list_member_added:' || source_member_id::text
      OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(rule->'listIds') selected WHERE selected::uuid=source_list_id) THEN
      RETURN jsonb_build_object('allowed',false,'reason','Trigger no longer selects the source list');
    END IF;
    PERFORM 1 FROM lead_lists l WHERE l.id=source_list_id AND l.organization_id=e.organization_id
      AND l.status='active' AND NOT coalesce(l.is_smart,false) AND coalesce(l.source_type,'manual')<>'smart' FOR SHARE;
    IF NOT FOUND THEN RETURN jsonb_build_object('allowed',false,'reason','Source list is unavailable'); END IF;
    PERFORM 1 FROM lead_list_members m WHERE m.id=source_member_id AND m.list_id=source_list_id AND m.contact_id=person.id FOR SHARE;
    IF NOT FOUND THEN RETURN jsonb_build_object('allowed',false,'reason','Contact was removed from the source list'); END IF;
  END IF;
  IF person.status IN ('unsubscribed','do_not_contact','bounced') OR person.outreach_status IN ('unsubscribed','do_not_contact','bounced') THEN
    RETURN jsonb_build_object('allowed',false,'reason','Contact is suppressed');
  END IF;
  IF e.event_type = 'reply_intent' THEN
    reply_at := coalesce(nullif(e.context->>'repliedAt','')::timestamptz, e.created_at);
    IF EXISTS (SELECT 1 FROM campaign_lead_progress p
      WHERE p.contact_id = person.id AND p.entry_context->>'type' = 'reply_intent'
        AND p.status IN ('pending','in_progress','waiting') AND NOT coalesce(p.is_test_contact,false)) THEN
      RETURN jsonb_build_object('allowed',false,'reason','Already in a reply follow-up automation');
    END IF;
    IF coalesce(nullif(rule->>'cooldownDays','')::int, 30) > 0 AND EXISTS (SELECT 1 FROM campaign_trigger_events o
      WHERE o.organization_id = e.organization_id AND o.contact_id = person.id AND o.id <> e.id
        AND o.event_type = 'reply_intent' AND o.status = 'enrolled'
        AND o.processed_at > now() - make_interval(days => coalesce(nullif(rule->>'cooldownDays','')::int, 30))) THEN
      RETURN jsonb_build_object('allowed',false,'reason','Started a reply follow-up for this contact recently');
    END IF;
    IF coalesce(rule#>>'{guards,followupSequence}','true') <> 'false' AND EXISTS (
      SELECT 1 FROM email_sequence_enrollments en
      JOIN leads l ON l.id = en.lead_id AND l.organization_id = e.organization_id
      WHERE en.status = 'active'
        AND (l.id::text = e.context->>'leadId' OR (person.primary_email IS NOT NULL AND l.email = person.primary_email))
        AND en.sequence_id IN (SELECT r.target_sequence_id FROM email_sequence_followup_rules r WHERE r.is_active)) THEN
      RETURN jsonb_build_object('allowed',false,'reason','An email follow-up sequence is already running');
    END IF;
    IF coalesce(rule#>>'{guards,aiActive}','true') <> 'false' AND (
      EXISTS (SELECT 1 FROM crm_conversations cv WHERE cv.organization_id = e.organization_id AND cv.contact_id = person.id AND cv.ai_enabled)
      OR EXISTS (SELECT 1 FROM inbox_autopilot_queue q WHERE q.organization_id = e.organization_id AND q.contact_id = person.id
        AND q.created_at >= reply_at - interval '1 minute' AND q.status IN ('pending','approved'))) THEN
      RETURN jsonb_build_object('allowed',false,'reason','The AI agent is already handling this contact');
    END IF;
    IF coalesce(rule#>>'{guards,teammateReplied}','true') <> 'false' AND EXISTS (SELECT 1 FROM crm_messages m
      WHERE m.contact_id = person.id AND m.organization_id = e.organization_id
        AND m.direction = 'outbound' AND m.sender_type = 'user' AND m.created_at >= reply_at) THEN
      RETURN jsonb_build_object('allowed',false,'reason','A teammate already replied');
    END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM campaign_lead_progress WHERE campaign_id = c.id AND contact_id = person.id AND NOT coalesce(is_test_contact,false)) THEN
    RETURN jsonb_build_object('allowed',false,'reason','Contact is already enrolled in this campaign');
  END IF;
  IF EXISTS (SELECT 1 FROM lead_list_members WHERE contact_id = person.id AND list_id = ANY(coalesce(c.exclusion_list_ids,'{}'::uuid[]))) THEN
    RETURN jsonb_build_object('allowed',false,'reason','Contact is on an exclusion list');
  END IF;
  SELECT coalesce(array_agg(DISTINCT sender.value::uuid),'{}'::uuid[]) INTO history_sender_ids
    FROM jsonb_each(coalesce(c.sender_accounts,'{}'::jsonb)) channel
    CROSS JOIN LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof(channel.value)='array' THEN channel.value ELSE '[]'::jsonb END) sender
    WHERE sender.value ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
  history_sender_ids:=ARRAY(SELECT DISTINCT x FROM unnest(history_sender_ids || coalesce(c.sender_account_ids,'{}'::uuid[])) x);
  IF contact_excluded_by_campaign_history(e.organization_id,c.id,person.id,c.exclude_other_campaigns,c.exclude_same_sender,history_sender_ids) THEN
    RETURN jsonb_build_object('allowed',false,'reason','Campaign history excludes this contact');
  END IF;
  eligible := filter_contact_ids_by_criteria(e.organization_id,ARRAY[person.id],coalesce(c.enroll_filter_criteria,'{}'::jsonb));
  IF NOT person.id = ANY(coalesce(eligible,'{}'::uuid[])) THEN RETURN jsonb_build_object('allowed',false,'reason','Contact does not meet enrollment filters'); END IF;
  list_ids := coalesce(nullif(c.lead_list_ids,'{}'::uuid[]),CASE WHEN c.lead_list_id IS NOT NULL THEN ARRAY[c.lead_list_id] ELSE '{}'::uuid[] END);
  eligible := filter_contact_ids_by_pipeline_gate(e.organization_id,list_ids,'linkedin_campaign',c.id,ARRAY[person.id]);
  IF NOT person.id = ANY(coalesce(eligible,'{}'::uuid[])) THEN RETURN jsonb_build_object('allowed',false,'reason','Lead processing has not approved this contact'); END IF;
  IF source_list_id IS NOT NULL THEN
    eligible := filter_contact_ids_by_pipeline_gate(e.organization_id,ARRAY[source_list_id],'linkedin_campaign',c.id,ARRAY[person.id]);
    IF NOT person.id = ANY(coalesce(eligible,'{}'::uuid[])) THEN RETURN jsonb_build_object('allowed',false,'reason','Source list processing has not approved this contact'); END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM campaign_trigger_events other WHERE other.organization_id=e.organization_id AND other.contact_id=e.contact_id AND other.id<>e.id AND other.status='processing' AND other.decision_state IN ('reserved','provider_completed','provider_unknown') AND other.lease_until>now()) THEN
    RETURN jsonb_build_object('allowed',false,'reason','Another campaign entry is processing this contact');
  END IF;
  SELECT n->>'id' INTO start_id FROM jsonb_array_elements(coalesce(c.sequence_nodes,'[]'::jsonb)) n WHERE n->>'type' = 'start' LIMIT 1;
  IF start_id IS NULL OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(c.sequence_edges,'[]'::jsonb)) edge WHERE edge->>'source'=start_id) THEN
    RETURN jsonb_build_object('allowed',false,'reason','Campaign sequence has no connected start step');
  END IF;
  SELECT coalesce(array_agg(value::uuid),'{}'::uuid[]) INTO channel_sender_ids
    FROM jsonb_array_elements_text(coalesce(c.sender_accounts->coalesce(e.channel,'linkedin'),'[]'::jsonb)) value
    WHERE value ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
  IF e.channel='linkedin' THEN channel_sender_ids:=ARRAY(SELECT DISTINCT x FROM unnest(channel_sender_ids || coalesce(c.sender_account_ids,'{}'::uuid[])) x); END IF;
  IF e.account_id IS NOT NULL AND (e.event_type IN ('connection_request','message_received','post_comment') OR e.channel='linkedin') THEN
    IF NOT e.account_id = ANY(channel_sender_ids) THEN
      RETURN jsonb_build_object('allowed',false,'reason','Receiving account must be selected as a campaign sender');
    END IF;
    bound_account := e.account_id;
  END IF;
  IF e.event_type = 'connection_request' AND e.account_id IS NULL THEN RETURN jsonb_build_object('allowed',false,'reason','Invitation account is missing'); END IF;
  IF bound_account IS NOT NULL AND NOT EXISTS (SELECT 1 FROM unipile_accounts a WHERE a.id=bound_account AND a.organization_id=e.organization_id AND a.status='active'
    AND lower(a.provider)=CASE WHEN e.channel='linkedin' THEN 'linkedin' WHEN e.channel='instagram' THEN 'instagram' WHEN e.channel='whatsapp' THEN 'whatsapp' WHEN e.channel='telegram' THEN 'telegram' ELSE lower(a.provider) END) THEN
    RETURN jsonb_build_object('allowed',false,'reason','Receiving account is disconnected');
  END IF;
  UPDATE campaign_trigger_events SET decision_state='reserved' WHERE id=e.id AND decision_state IS DISTINCT FROM 'provider_completed';
  IF NOT p_enroll THEN RETURN jsonb_build_object('allowed',true); END IF;
  IF e.event_type='connection_request' AND e.provider_decision IS DISTINCT FROM 'accept' THEN
    RETURN jsonb_build_object('allowed',false,'reason','Invitation has not been accepted');
  END IF;
  confirmed_connection := e.channel='linkedin' AND (e.provider_decision='accept' OR (e.context->>'native'='true' AND e.context->>'connected'='true'));
  IF (e.context->>'conversationId') ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN
    SELECT cv.id INTO conversation_id FROM crm_conversations cv WHERE cv.id=(e.context->>'conversationId')::uuid AND cv.organization_id=e.organization_id AND cv.contact_id=e.contact_id;
  END IF;
  INSERT INTO campaign_lead_progress(campaign_id,contact_id,status,current_node_id,next_action_at,is_test_contact,sender_account_id,channel_used,crm_conversation_id,connection_sent_at,connection_accepted_at,entry_context)
  VALUES(c.id,person.id,'pending',start_id,now(),false,bound_account,e.channel,conversation_id,CASE WHEN confirmed_connection THEN now() ELSE NULL END,CASE WHEN confirmed_connection THEN now() ELSE NULL END,jsonb_build_object('event_id',e.id,'trigger_id',e.trigger_id,'type',e.event_type,'account_id',bound_account,'channel',e.channel,'native',e.context->'native')
    || CASE WHEN e.event_type='reply_intent' THEN jsonb_strip_nulls(jsonb_build_object('reply',jsonb_build_object('intent',e.context->'intent','confidence',e.context->'confidence','messageId',e.context->'messageId','conversationId',e.context->'replyConversationId','sequenceId',e.context->'sequenceId','step',e.context->'step','mailboxId',e.context->'mailboxId','sourceCampaignId',e.context->'sourceCampaignId','repliedAt',e.context->'repliedAt'))) ELSE '{}'::jsonb END)
  RETURNING id INTO progress_id;
  UPDATE campaign_trigger_events SET status='enrolled',reason='Qualified and enrolled',processed_at=now(),lease_until=NULL WHERE id=e.id;
  RETURN jsonb_build_object('allowed',true,'progress_id',progress_id);
END;
$_$;

CREATE OR REPLACE FUNCTION "public"."ai_agents_bump_version"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF (NEW.instructions, NEW.inputs, NEW.outputs, NEW.categories, NEW.model, NEW.use_case, NEW.max_results)
     IS DISTINCT FROM (OLD.instructions, OLD.inputs, OLD.outputs, OLD.categories, OLD.model, OLD.use_case, OLD.max_results) THEN
    NEW.version := OLD.version + 1;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

ALTER FUNCTION "public"."ai_agents_bump_version"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."ai_fit_key"("p_text" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    AS $$
  SELECT CASE
    WHEN nullif(btrim(coalesce(p_text, '')), '') IS NULL THEN NULL
    ELSE md5(lower(regexp_replace(btrim(p_text), '\s+', ' ', 'g')))
  END;
$$;

ALTER FUNCTION "public"."ai_fit_key"("p_text" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."ai_fit_sample_contacts"("p_org" "uuid", "p_list_ids" "uuid"[], "p_limit" integer DEFAULT 12) RETURNS TABLE("contact_id" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  PERFORM public.assert_smart_segment_org_access(p_org);

  RETURN QUERY
  SELECT s.contact_id
  FROM public.ai_fit_source_ids(p_org, p_list_ids) s
  ORDER BY random()
  LIMIT greatest(1, least(coalesce(p_limit, 12), 50));
END;
$$;

ALTER FUNCTION "public"."ai_fit_sample_contacts"("p_org" "uuid", "p_list_ids" "uuid"[], "p_limit" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."ai_fit_source_ids"("p_org" "uuid", "p_list_ids" "uuid"[]) RETURNS TABLE("contact_id" "uuid")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT m.contact_id
  FROM public.lead_lists l
  JOIN public.lead_list_members m ON m.list_id = l.id
  WHERE l.organization_id = p_org AND l.id = ANY(p_list_ids)
    AND NOT coalesce(l.is_smart, false)
  UNION
  SELECT e.id
  FROM public.lead_lists l
  CROSS JOIN LATERAL public.smart_list_eligible_contact_ids(l.id) e(id)
  WHERE l.organization_id = p_org AND l.id = ANY(p_list_ids) AND l.is_smart;
$$;

ALTER FUNCTION "public"."ai_fit_source_ids"("p_org" "uuid", "p_list_ids" "uuid"[]) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."ai_fit_summary"("p_org" "uuid", "p_list_ids" "uuid"[], "p_text" "text") RETURNS TABLE("total" integer, "checked" integer, "matched" integer, "not_matched" integer, "unclear" integer)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_key text := public.ai_fit_key(p_text);
BEGIN
  PERFORM public.assert_smart_segment_org_access(p_org);

  RETURN QUERY
  SELECT
    count(*)::integer,
    count(f.contact_id)::integer,
    count(*) FILTER (WHERE f.verdict = 'match')::integer,
    count(*) FILTER (WHERE f.verdict = 'no_match')::integer,
    count(*) FILTER (WHERE f.verdict = 'unknown')::integer
  FROM public.ai_fit_source_ids(p_org, p_list_ids) s
  LEFT JOIN public.contact_fit_checks f
    ON f.contact_id = s.contact_id AND f.criteria_key = v_key;
END;
$$;

ALTER FUNCTION "public"."ai_fit_summary"("p_org" "uuid", "p_list_ids" "uuid"[], "p_text" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."ai_fit_unchecked_contacts"("p_org" "uuid", "p_list_ids" "uuid"[], "p_key" "text", "p_limit" integer DEFAULT 200) RETURNS TABLE("contact_id" "uuid")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  PERFORM public.assert_smart_segment_org_access(p_org);
  IF p_key IS NULL THEN RETURN; END IF;

  RETURN QUERY
  SELECT s.contact_id
  FROM public.ai_fit_source_ids(p_org, p_list_ids) s
  WHERE NOT EXISTS (
    SELECT 1 FROM public.contact_fit_checks f
    WHERE f.contact_id = s.contact_id
      AND f.criteria_key = p_key
      AND (
        f.verdict <> 'unknown'
        OR f.checked_at >= coalesce(
          (SELECT c.enriched_at FROM public.crm_contacts c WHERE c.id = f.contact_id),
          '-infinity'::timestamptz)
      )
  )
  LIMIT greatest(1, least(coalesce(p_limit, 200), 2000));
END;
$$;

ALTER FUNCTION "public"."ai_fit_unchecked_contacts"("p_org" "uuid", "p_list_ids" "uuid"[], "p_key" "text", "p_limit" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."api_access_keys_guard_identity"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') AND (
       NEW.organization_id IS DISTINCT FROM OLD.organization_id
    OR NEW.user_id IS DISTINCT FROM OLD.user_id
    OR NEW.key_hash IS DISTINCT FROM OLD.key_hash
    OR NEW.target_organization_id IS DISTINCT FROM OLD.target_organization_id
  ) THEN
    RAISE EXCEPTION 'An API key''s workspace, owner and secret cannot be changed' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."api_access_keys_guard_identity"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."api_key_target_allowed"("p_org_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  -- Same rules as validateOrgAccess() in the mcp edge function, plus super admins.
  SELECT p_org_id IS NULL
      OR public.is_super_admin(auth.uid())
      OR EXISTS (SELECT 1 FROM organization_members
                 WHERE user_id = auth.uid() AND organization_id = p_org_id)
      OR EXISTS (SELECT 1 FROM organizations o JOIN users u ON u.id = auth.uid()
                 WHERE o.id = p_org_id AND o.parent_id IS NOT NULL AND o.parent_id = u.organization_id)
      OR EXISTS (SELECT 1 FROM users
                 WHERE id = auth.uid() AND p_org_id = ANY (COALESCE(can_access_organizations, '{}')));
$$;

ALTER FUNCTION "public"."api_key_target_allowed"("p_org_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."append_table_csv_rows"("p_list_id" "uuid", "p_import_id" "uuid", "p_offset" integer, "p_rows" "jsonb") RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  workspace uuid;
  inserted integer;
BEGIN
  SELECT l.organization_id INTO workspace FROM public.lead_lists l
    WHERE l.id = p_list_id AND l.source_type = 'table' AND l.status IS DISTINCT FROM 'archived';
  IF NOT FOUND THEN RAISE EXCEPTION 'The destination table is unavailable.' USING ERRCODE = '22023'; END IF;
  IF p_import_id IS NULL OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 100000
    OR jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(p_rows) NOT BETWEEN 1 AND 200
    OR octet_length(p_rows::text) > 2000000 THEN
    RAISE EXCEPTION 'A CSV batch must have 1–200 rows and be at most 2 MB.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_rows) item WHERE jsonb_typeof(item) <> 'object' OR item = '{}'::jsonb) THEN
    RAISE EXCEPTION 'Each CSV row needs one or more mapped fields.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_rows) item CROSS JOIN LATERAL jsonb_object_keys(item) field_name
    WHERE NOT EXISTS (SELECT 1 FROM public.list_columns c WHERE c.list_id = p_list_id AND c.organization_id = workspace
      AND c.key = field_name AND c.type IN ('text','number','url','email','phone','boolean'))
  ) THEN
    RAISE EXCEPTION 'Map CSV fields to editable columns in this table.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.list_rows (organization_id, list_id, data, dedupe_key)
  SELECT workspace, p_list_id, value, 'csv-append:' || p_import_id::text || ':' || (p_offset + ordinality)::text
  FROM jsonb_array_elements(p_rows) WITH ORDINALITY
  ON CONFLICT (list_id,dedupe_key) DO NOTHING;
  GET DIAGNOSTICS inserted = ROW_COUNT;
  RETURN inserted;
END;
$$;

ALTER FUNCTION "public"."append_table_csv_rows"("p_list_id" "uuid", "p_import_id" "uuid", "p_offset" integer, "p_rows" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."apply_domain_probe_outcome"("p_domain_id" "uuid", "p_outcome" "text", "p_reason" "text" DEFAULT NULL::"text", "p_source" "text" DEFAULT 'probe'::"text", "p_rest_days" integer DEFAULT 56, "p_clean_probes_to_healthy" integer DEFAULT 3) RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_current   text;
  v_rest      timestamptz;
  v_streak    integer;
  v_next      text;
  v_now       timestamptz := now();
  v_probe_gap interval;
  v_outcome text := p_outcome;
begin
  select health_status, rest_until, clean_probe_streak
    into v_current, v_rest, v_streak
  from email_sending_domains
  where id = p_domain_id
  for update;

  if not found then
    return null;
  end if;

  v_current := coalesce(v_current, 'unknown');
  v_streak  := coalesce(v_streak, 0);
  v_next    := v_current;

  -- Old/in-flight callers cannot award clean recovery credit. The atomic
  -- finalizer checks the recorded transport, trace and UTC observation day.
  IF p_source = 'probe' AND p_outcome = 'delivered' THEN
    v_outcome := CASE WHEN p_reason = 'SMTP handoff accepted by recipient MX' THEN 'smtp_accepted' ELSE 'delivered_observation' END;
  END IF;

  if v_outcome = 'failed_550' then
    v_next := 'burned';
    v_streak := 0;
    v_rest := v_now + make_interval(days => p_rest_days);

    update email_sending_domains
       set health_status      = v_next,
           consecutive_550    = coalesce(consecutive_550, 0) + 1,
           last_550_at        = v_now,
           last_550_reason    = left(coalesce(p_reason, 'reputation rejection'), 1000),
           rest_until         = v_rest,
           clean_probe_streak = 0,
           domain_health      = 'burned',
           burned_at          = coalesce(burned_at, v_now),
           updated_at         = v_now
     where id = p_domain_id;

  elsif v_outcome = 'spam' then
    if v_current <> 'burned' then
      v_next := 'degrading';
      v_streak := 0;
      update email_sending_domains
         set health_status      = v_next,
             clean_probe_streak = 0,
             updated_at         = v_now
       where id = p_domain_id;
    end if;

  elsif v_outcome = 'delivered' then
    if v_current = 'burned' then
      if v_rest is not null and v_now < v_rest then
        v_next := 'burned';
      else
        v_next := 'recovering';
        v_streak := 1;
        update email_sending_domains
           set health_status      = v_next,
               clean_probe_streak = v_streak,
               updated_at         = v_now
         where id = p_domain_id;
      end if;

    elsif v_current in ('recovering', 'degrading') then
      v_streak := v_streak + 1;
      if v_streak >= p_clean_probes_to_healthy then
        v_next := 'healthy';
        update email_sending_domains
           set health_status           = v_next,
               clean_probe_streak      = v_streak,
               consecutive_550         = 0,
               rest_until              = null,
               reputation_blocked_at   = null,
               reputation_block_reason = null,
               domain_health           = 'healthy',
               burned_at               = null,
               updated_at              = v_now
         where id = p_domain_id;
      else
        update email_sending_domains
           set clean_probe_streak = v_streak,
               updated_at         = v_now
         where id = p_domain_id;
      end if;

    else
      v_next := 'healthy';
      v_streak := v_streak + 1;
      update email_sending_domains
         set health_status      = v_next,
             clean_probe_streak = v_streak,
             updated_at         = v_now
       where id = p_domain_id;
    end if;
  end if;

  if p_source in ('probe', 'probe_confirmed') then
    v_probe_gap := case
      when v_outcome = 'send_failed' then interval '1 day'
      when v_next in ('burned', 'recovering') then interval '14 days'
      else interval '7 days'
    end;

    update email_sending_domains
       set last_probe_at    = v_now,
           last_probe_result = case when v_outcome = 'delivered_observation' then 'delivered' else v_outcome end,
           next_probe_at     = date_trunc('day', v_now) + v_probe_gap,
           updated_at        = v_now
     where id = p_domain_id;
  end if;

  if v_next is distinct from v_current then
    insert into email_domain_health_log (domain_id, domain_health, notes)
    values (
      p_domain_id,
      v_next,
      format('health_status %s -> %s via %s (%s)%s',
             v_current, v_next, p_source, v_outcome,
             case when p_reason is null then '' else ': ' || left(p_reason, 500) end)
    );
  end if;

  return v_next;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."apply_http_table_refresh_rows"("p_list_id" "uuid", "p_organization_id" "uuid", "p_job_id" "uuid", "p_identity_field" "text", "p_mode" "text", "p_rows" "jsonb", "p_keys" "jsonb") RETURNS TABLE("inserted_count" integer, "updated_count" integer)
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  WITH inputs AS (
    SELECT DISTINCT ON (identity.identity_hash)
      identity.identity_hash, item.ordinality,
      coalesce((SELECT jsonb_object_agg(p_keys->>field.key, field.value)
               FROM jsonb_each(item.value) field WHERE p_keys ? field.key), '{}'::jsonb) AS mapped
    FROM jsonb_array_elements(p_rows) WITH ORDINALITY AS item(value, ordinality)
    CROSS JOIN LATERAL (VALUES (public.table_http_identity_hash(item.value->p_identity_field))) identity(identity_hash)
    WHERE identity.identity_hash IS NOT NULL
    ORDER BY identity.identity_hash, CASE WHEN p_mode = 'upsert' THEN -item.ordinality ELSE item.ordinality END
  ), matches AS (
    SELECT i.*, identity.row_id FROM inputs i
    LEFT JOIN public.table_http_refresh_identities identity ON identity.list_id = p_list_id
      AND identity.identity_field_hash = encode(sha256(convert_to(p_identity_field, 'UTF8')), 'hex')
      AND identity.identity_hash = i.identity_hash
  ), updates AS (
    UPDATE public.list_rows r SET data = r.data || m.mapped, updated_at = clock_timestamp()
    FROM matches m
    WHERE p_mode = 'upsert' AND r.id = m.row_id AND r.list_id = p_list_id AND r.organization_id = p_organization_id
      AND r.data IS DISTINCT FROM r.data || m.mapped
    RETURNING r.id
  ), inserts AS (
    INSERT INTO public.list_rows (list_id, organization_id, data, import_job_id, dedupe_key)
    SELECT p_list_id, p_organization_id, m.mapped, p_job_id, 'http-refresh:' || p_job_id || ':' || m.identity_hash
    FROM matches m WHERE m.row_id IS NULL ORDER BY m.ordinality
    RETURNING id, dedupe_key
  ), identities AS (
    INSERT INTO public.table_http_refresh_identities (list_id, identity_field_hash, identity_hash, row_id)
    SELECT p_list_id, encode(sha256(convert_to(p_identity_field, 'UTF8')), 'hex'), split_part(i.dedupe_key, ':', 3), i.id
    FROM inserts i RETURNING row_id
  )
  SELECT (SELECT count(*)::int FROM identities), (SELECT count(*)::int FROM updates)
$$;

ALTER FUNCTION "public"."apply_http_table_refresh_rows"("p_list_id" "uuid", "p_organization_id" "uuid", "p_job_id" "uuid", "p_identity_field" "text", "p_mode" "text", "p_rows" "jsonb", "p_keys" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."apply_list_cells"("p_list_id" "uuid", "p_updates" "jsonb") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE n INTEGER;
BEGIN
  UPDATE public.list_rows r
     SET data = r.data || COALESCE(u.data, '{}'::jsonb),
         cell_meta = r.cell_meta || COALESCE(u.meta, '{}'::jsonb),
         updated_at = now()
    FROM jsonb_to_recordset(p_updates) AS u(id BIGINT, data JSONB, meta JSONB)
   WHERE r.id = u.id AND r.list_id = p_list_id;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

ALTER FUNCTION "public"."apply_list_cells"("p_list_id" "uuid", "p_updates" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."apply_phishing_verdict"("p_message_id" "uuid", "p_verdict" "jsonb", "p_contact_tag" "text", "p_contact_fields" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_org UUID;
  v_conv UUID;
  v_contact UUID;
  v_fields JSONB := jsonb_strip_nulls(COALESCE(p_contact_fields, '{}'::jsonb));
  v_conv_rows INTEGER := 0;
  v_contact_rows INTEGER := 0;
BEGIN
  UPDATE crm_messages
     SET metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('phishing', p_verdict)
   WHERE id = p_message_id
  RETURNING organization_id, conversation_id, contact_id INTO v_org, v_conv, v_contact;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'message_not_found');
  END IF;

  IF v_conv IS NOT NULL THEN
    UPDATE crm_conversations
       SET metadata = COALESCE(metadata, '{}'::jsonb)
             || jsonb_build_object('phishing_warning', p_verdict || jsonb_build_object('message_id', p_message_id))
     WHERE id = v_conv
       AND organization_id = v_org
       AND ((metadata -> 'phishing_warning') IS NULL OR (metadata -> 'phishing_warning') ? 'dismissed_at');
    GET DIAGNOSTICS v_conv_rows = ROW_COUNT;
  END IF;

  IF v_contact IS NOT NULL AND COALESCE(p_contact_tag, '') <> '' THEN
    UPDATE crm_contacts
       SET tags = CASE
                    WHEN p_contact_tag = ANY (COALESCE(tags, '{}'::text[])) THEN tags
                    ELSE array_append(COALESCE(tags, '{}'::text[]), p_contact_tag)
                  END,
           custom_fields = v_fields || COALESCE(custom_fields, '{}'::jsonb)
     WHERE id = v_contact
       AND organization_id = v_org
       AND (
         NOT (p_contact_tag = ANY (COALESCE(tags, '{}'::text[])))
         OR NOT (COALESCE(custom_fields, '{}'::jsonb) ?& ARRAY(SELECT jsonb_object_keys(v_fields)))
       );
    GET DIAGNOSTICS v_contact_rows = ROW_COUNT;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'conversation_updated', v_conv_rows > 0,
    'contact_updated', v_contact_rows > 0
  );
END;
$$;

ALTER FUNCTION "public"."apply_phishing_verdict"("p_message_id" "uuid", "p_verdict" "jsonb", "p_contact_tag" "text", "p_contact_fields" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."apply_skool_membership"("p_email" "text") RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_member public.skool_members%ROWTYPE;
  v_org    public.organizations%ROWTYPE;
BEGIN
  SELECT * INTO v_member FROM public.skool_members WHERE email = lower(btrim(p_email));
  IF NOT FOUND THEN
    RETURN 'not_member';
  END IF;

  IF v_member.claimed_organization_id IS NOT NULL THEN
    SELECT * INTO v_org FROM public.organizations WHERE id = v_member.claimed_organization_id;
  END IF;
  IF v_org.id IS NULL THEN
    SELECT o.* INTO v_org
    FROM public.users u
    JOIN public.organizations o ON o.id = u.organization_id
    WHERE lower(u.email) = lower(btrim(p_email))
    LIMIT 1;
  END IF;
  IF v_org.id IS NULL THEN
    RETURN 'no_aca_user';
  END IF;

  IF v_org.stripe_subscription_id IS NOT NULL THEN
    RETURN 'stripe_managed';
  END IF;

  IF v_member.status = 'active' THEN
    IF v_org.subscription_status IS DISTINCT FROM 'active' OR v_org.trial_ends_at IS NOT NULL THEN
      UPDATE public.organizations
         SET subscription_status = 'active',
             trial_ends_at = NULL,
             plan_tier = 'pro',
             plan_changed_at = now()
       WHERE id = v_org.id;
      RETURN 'activated';
    END IF;
    RETURN 'already_active';
  END IF;

  IF v_org.subscription_status = 'active' THEN
    UPDATE public.organizations
       SET subscription_status = 'canceled',
           plan_changed_at = now()
     WHERE id = v_org.id;
    RETURN 'canceled';
  END IF;
  RETURN 'noop';
END;
$$;

ALTER FUNCTION "public"."apply_skool_membership"("p_email" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."automation_campaign_skip_reasons"("p_campaign_id" "uuid", "p_contact_ids" "uuid"[], "p_gate_list_ids" "uuid"[] DEFAULT NULL::"uuid"[]) RETURNS TABLE("contact_id" "uuid", "reason" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
#variable_conflict use_column
DECLARE
  v_c record;
  v_filtered uuid[];
  v_gated uuid[];
BEGIN
  SELECT lc.id, lc.organization_id, lc.exclusion_list_ids, lc.exclude_other_campaigns,
         lc.exclude_same_sender, lc.sender_account_ids, lc.enroll_filter_criteria
    INTO v_c
  FROM public.linkedin_campaigns lc WHERE lc.id = p_campaign_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Automation not found' USING ERRCODE = 'P0002';
  END IF;
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND public.get_user_org_role(auth.uid(), v_c.organization_id) IS NULL THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  v_filtered := public.filter_contact_ids_by_criteria(
    v_c.organization_id, COALESCE(p_contact_ids, '{}'::uuid[]), COALESCE(v_c.enroll_filter_criteria, '{}'::jsonb));
  v_gated := CASE
    WHEN p_gate_list_ids IS NULL THEN COALESCE(p_contact_ids, '{}'::uuid[])
    ELSE public.filter_contact_ids_by_pipeline_gate(
      v_c.organization_id, p_gate_list_ids, 'linkedin_campaign', p_campaign_id, COALESCE(p_contact_ids, '{}'::uuid[]))
  END;
  RETURN QUERY
  WITH
  ids AS (SELECT DISTINCT u AS cid FROM unnest(COALESCE(p_contact_ids, '{}'::uuid[])) u WHERE u IS NOT NULL),
  kept_filter AS (SELECT DISTINCT u AS cid FROM unnest(COALESCE(v_filtered, '{}'::uuid[])) u),
  kept_gate AS (SELECT DISTINCT u AS cid FROM unnest(COALESCE(v_gated, '{}'::uuid[])) u)
  SELECT ids.cid,
    CASE
      WHEN c.id IS NULL THEN 'not_found'
      WHEN EXISTS (
        SELECT 1 FROM public.campaign_lead_progress p
        WHERE p.campaign_id = p_campaign_id AND p.contact_id = ids.cid AND NOT COALESCE(p.is_test_contact, false)
      ) THEN 'already_here'
      WHEN COALESCE(c.status, '') IN ('unsubscribed', 'do_not_contact', 'bounced')
        OR COALESCE(c.outreach_status, '') IN ('unsubscribed', 'do_not_contact', 'bounced') THEN 'suppressed'
      WHEN COALESCE(NULLIF(btrim(c.primary_email), ''), NULLIF(btrim(c.email), '')) IS NULL
       AND COALESCE(NULLIF(btrim(c.primary_linkedin_url), ''), NULLIF(btrim(c.linkedin_url), '')) IS NULL
       AND COALESCE(NULLIF(btrim(c.primary_phone), ''), NULLIF(btrim(c.phone), '')) IS NULL THEN 'no_channel'
      WHEN cardinality(COALESCE(v_c.exclusion_list_ids, '{}'::uuid[])) > 0
       AND EXISTS (SELECT 1 FROM public.lead_list_members m WHERE m.contact_id = ids.cid AND m.list_id = ANY(v_c.exclusion_list_ids)) THEN 'excluded'
      WHEN public.contact_excluded_by_campaign_history(
        v_c.organization_id, p_campaign_id, ids.cid,
        v_c.exclude_other_campaigns, v_c.exclude_same_sender, v_c.sender_account_ids) THEN 'in_other'
      WHEN kf.cid IS NULL THEN 'filtered_out'
      WHEN kg.cid IS NULL THEN 'awaiting_pipeline'
      ELSE NULL
    END
  FROM ids
  LEFT JOIN public.crm_contacts c ON c.id = ids.cid AND c.organization_id = v_c.organization_id
  LEFT JOIN kept_filter kf ON kf.cid = ids.cid
  LEFT JOIN kept_gate kg ON kg.cid = ids.cid;
END;
$$;

ALTER FUNCTION "public"."automation_campaign_skip_reasons"("p_campaign_id" "uuid", "p_contact_ids" "uuid"[], "p_gate_list_ids" "uuid"[]) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."automation_segment_people"("p_org" "uuid", "p_list_id" "uuid", "p_cap" integer) RETURNS TABLE("ids" "uuid"[], "total" integer, "sampled" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_smart boolean;
  v_total integer;
  v_ids uuid[];
  v_seeds uuid[];
BEGIN
  SELECT COALESCE(l.is_smart, false) INTO v_smart
  FROM public.lead_lists l WHERE l.id = p_list_id AND l.organization_id = p_org;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Segment not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_smart THEN
    SELECT COALESCE(array_agg(s.contact_id), '{}'::uuid[]) INTO v_ids
    FROM public.lead_source_contacts(p_org, ARRAY[p_list_id]) s;
    v_total := cardinality(v_ids);
    IF v_total > p_cap THEN
      SELECT array_agg(x.id) INTO v_ids
      FROM (SELECT u.id FROM unnest(v_ids) AS u(id) ORDER BY random() LIMIT 2500) x;
      RETURN QUERY SELECT v_ids, v_total, true;
    ELSE
      RETURN QUERY SELECT v_ids, v_total, false;
    END IF;
    RETURN;
  END IF;

  SELECT COALESCE(l.lead_count, 0) INTO v_total FROM public.lead_lists l WHERE l.id = p_list_id;
  IF v_total > p_cap THEN
    v_seeds := ARRAY(SELECT gen_random_uuid() FROM generate_series(1, 10));
    SELECT COALESCE(array_agg(DISTINCT s.contact_id), '{}'::uuid[]) INTO v_ids
    FROM unnest(v_seeds) AS g(seed)
    CROSS JOIN LATERAL (
      SELECT m.contact_id FROM public.lead_list_members m
      WHERE m.list_id = p_list_id AND m.contact_id >= g.seed
      ORDER BY m.contact_id
      LIMIT 250
    ) s;
    RETURN QUERY SELECT v_ids, v_total, true;
  ELSE
    SELECT COALESCE(array_agg(m.contact_id), '{}'::uuid[]) INTO v_ids
    FROM public.lead_list_members m WHERE m.list_id = p_list_id;
    RETURN QUERY SELECT v_ids, cardinality(v_ids), false;
  END IF;
END;
$$;

ALTER FUNCTION "public"."automation_segment_people"("p_org" "uuid", "p_list_id" "uuid", "p_cap" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."calendar_youtube_media_usage"("p_org" "uuid") RETURNS TABLE("max_workspace_bytes" bigint, "used_workspace_bytes" numeric)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  SELECT COALESCE(
      (SELECT limits.max_workspace_bytes FROM public.calendar_youtube_media_limits limits WHERE limits.organization_id = p_org),
      53687091200
    ),
    COALESCE((SELECT sum(a.byte_length) FROM public.calendar_youtube_media a WHERE a.organization_id = p_org), 0);
$$;

ALTER FUNCTION "public"."calendar_youtube_media_usage"("p_org" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."cancel_email_enrollment_job"("p_job_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_old TEXT;
BEGIN
  SELECT j.status INTO v_old FROM public.email_enrollment_jobs j
  WHERE j.id = p_job_id
    AND j.status IN ('queued','pending','snapshotting','running')
    AND j.organization_id IN (
      SELECT organization_id FROM public.organization_members WHERE user_id = auth.uid()
    )
  FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  UPDATE public.email_enrollment_jobs
  SET status = 'cancelled', completed_at = NOW(), updated_at = NOW()
  WHERE id = p_job_id;
  IF v_old = 'queued' THEN
    DELETE FROM public.email_enrollment_job_members WHERE job_id = p_job_id;
  END IF;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION "public"."cancel_scheduled_replies_on_inbound"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NEW.contact_id IS NULL THEN
    RETURN NEW;
  END IF;

  UPDATE public.crm_message_queue
     SET status = 'cancelled',
         cancelled_reason = 'contact_replied',
         cancelled_at = now(),
         updated_at = now(),
         metadata = coalesce(metadata, '{}'::jsonb)
                    || jsonb_build_object('cancelled_by_message_id', NEW.id)
   WHERE contact_id = NEW.contact_id
     AND organization_id = NEW.organization_id
     AND cancel_on_reply
     AND status IN ('pending', 'rate_limited');

  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."cancel_scheduled_replies_on_inbound"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."check_calendar_youtube_media_reference"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
DECLARE
  reference text := NEW.publish_content->>'videoUrl';
  asset_id uuid;
BEGIN
  IF reference IS NULL OR reference NOT LIKE 'youtube-media:%'
    OR NEW.status NOT IN ('open', 'draft', 'pending', 'publishing', 'failed') THEN
    RETURN NEW;
  END IF;
  IF NEW.platform IS DISTINCT FROM 'youtube' OR NEW.account_id IS NULL OR NEW.account_id !~
    '^direct:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    OR reference !~ '^youtube-media:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'Private video sources require an ACA YouTube destination.' USING ERRCODE = '23514';
  END IF;
  asset_id := substring(reference FROM 15)::uuid;
  -- A write updates the expiry and prevents a cleanup query that started just
  -- before this queue mutation from overlooking the newly attached reference.
  UPDATE public.calendar_youtube_media
  SET expires_at = greatest(expires_at, now() + interval '30 days')
  WHERE id = asset_id AND organization_id = NEW.organization_id AND state = 'ready';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This private YouTube video is unavailable in this workspace.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$_$;

ALTER FUNCTION "public"."check_calendar_youtube_media_reference"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."check_skool_webhook_secret"("p_secret" "text") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT coalesce(p_secret, '') <> ''
     AND EXISTS (
       SELECT 1 FROM vault.decrypted_secrets
       WHERE name = 'skool_webhook_secret' AND decrypted_secret = p_secret
     );
$$;

ALTER FUNCTION "public"."check_skool_webhook_secret"("p_secret" "text") OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."agent_tasks" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "kind" "text" NOT NULL,
    "status" "text" DEFAULT 'open'::"text" NOT NULL,
    "subject_type" "text" NOT NULL,
    "subject_id" "uuid" NOT NULL,
    "title" "text" DEFAULT ''::"text" NOT NULL,
    "due_at" timestamp with time zone,
    "priority" integer DEFAULT 0 NOT NULL,
    "payload" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "result" "jsonb",
    "claimed_by_label" "text",
    "claimed_by_user_id" "uuid",
    "claimed_at" timestamp with time zone,
    "claim_expires_at" timestamp with time zone,
    "attempts" integer DEFAULT 0 NOT NULL,
    "source" "text" DEFAULT 'user'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "completed_at" timestamp with time zone,
    "subscription_owner_id" "uuid",
    CONSTRAINT "agent_tasks_kind_check" CHECK (("kind" = ANY (ARRAY['fill_slot'::"text", 'draft_reply'::"text", 'personalize_leads'::"text", 'write_sequence'::"text", 'review_campaign'::"text", 'mine_voc'::"text", 'review_performance'::"text", 'strategy_request'::"text", 'research_rows'::"text", 'draft_agent'::"text", 'find_rows'::"text"]))),
    CONSTRAINT "agent_tasks_label_len" CHECK ((("claimed_by_label" IS NULL) OR ("char_length"("claimed_by_label") <= 120))),
    CONSTRAINT "agent_tasks_payload_object" CHECK (("jsonb_typeof"("payload") = 'object'::"text")),
    CONSTRAINT "agent_tasks_source_check" CHECK (("source" = ANY (ARRAY['autopilot'::"text", 'inbox'::"text", 'list'::"text", 'user'::"text", 'strategist'::"text", 'table'::"text", 'workflow'::"text"]))),
    CONSTRAINT "agent_tasks_status_check" CHECK (("status" = ANY (ARRAY['open'::"text", 'claimed'::"text", 'done'::"text", 'skipped'::"text", 'cancelled'::"text"]))),
    CONSTRAINT "agent_tasks_title_len" CHECK (("char_length"("title") <= 300))
);

ALTER TABLE "public"."agent_tasks" OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."claim_agent_tasks"("p_org" "uuid", "p_kinds" "text"[] DEFAULT NULL::"text"[], "p_limit" integer DEFAULT 5, "p_label" "text" DEFAULT NULL::"text", "p_user" "uuid" DEFAULT NULL::"uuid", "p_task_ids" "uuid"[] DEFAULT NULL::"uuid"[], "p_due_before" timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS SETOF "public"."agent_tasks"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  PERFORM public.release_expired_agent_tasks(p_org);

  RETURN QUERY
  WITH picked AS (
    SELECT t.id
      FROM public.agent_tasks t
     WHERE t.organization_id = p_org
       AND t.status = 'open'
       AND (p_kinds IS NULL OR t.kind = ANY (p_kinds))
       AND (p_task_ids IS NULL OR t.id = ANY (p_task_ids))
       AND (p_due_before IS NULL OR t.due_at <= p_due_before)
     ORDER BY t.due_at ASC NULLS LAST, t.priority DESC, t.created_at ASC
     LIMIT greatest(1, least(coalesce(p_limit, 5), 50))
       FOR UPDATE OF t SKIP LOCKED
  )
  UPDATE public.agent_tasks t
     SET status = 'claimed',
         claimed_by_label = left(coalesce(nullif(trim(p_label), ''), 'Agent'), 120),
         claimed_by_user_id = p_user,
         claimed_at = now(),
         claim_expires_at = now() + interval '30 minutes'
    FROM picked
   WHERE t.id = picked.id
  RETURNING t.*;
END;
$$;

ALTER FUNCTION "public"."claim_agent_tasks"("p_org" "uuid", "p_kinds" "text"[], "p_limit" integer, "p_label" "text", "p_user" "uuid", "p_task_ids" "uuid"[], "p_due_before" timestamp with time zone) OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."calendar_youtube_media" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid",
    "uploader_id" "uuid" NOT NULL,
    "object_key" "text" NOT NULL,
    "file_name" "text" NOT NULL,
    "byte_length" bigint NOT NULL,
    "content_type" "text" NOT NULL,
    "state" "text" DEFAULT 'uploading'::"text" NOT NULL,
    "upload_id" "text",
    "keep" boolean DEFAULT false NOT NULL,
    "lease_token" "uuid",
    "lease_until" timestamp with time zone DEFAULT '-infinity'::timestamp with time zone NOT NULL,
    "expires_at" timestamp with time zone DEFAULT ("now"() + '1 day'::interval) NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "calendar_youtube_media_byte_length_check" CHECK ((("byte_length" >= 16) AND ("byte_length" <= '10737418240'::bigint))),
    CONSTRAINT "calendar_youtube_media_content_type_check" CHECK (("content_type" = ANY (ARRAY['video/mp4'::"text", 'video/quicktime'::"text"]))),
    CONSTRAINT "calendar_youtube_media_state_check" CHECK (("state" = ANY (ARRAY['uploading'::"text", 'completing'::"text", 'ready'::"text", 'deleting'::"text"])))
);

ALTER TABLE "public"."calendar_youtube_media" OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."claim_calendar_youtube_media_cleanup"("p_limit" integer DEFAULT 4) RETURNS SETOF "public"."calendar_youtube_media"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  WITH candidates AS (
    SELECT a.id
    FROM public.calendar_youtube_media a
    WHERE a.lease_until < now()
      AND (a.state = 'deleting' OR a.organization_id IS NULL OR (a.expires_at < now() AND NOT a.keep))
      AND NOT EXISTS (
        SELECT 1 FROM public.publish_queue q
        WHERE q.organization_id = a.organization_id
          AND q.publish_content->>'videoUrl' = 'youtube-media:' || a.id::text
          AND q.publish_content->>'videoUrl' LIKE 'youtube-media:%'
          AND q.status IN ('open', 'draft', 'pending', 'publishing', 'failed')
      )
    ORDER BY a.expires_at
    LIMIT greatest(0, least(p_limit, 4))
    FOR UPDATE OF a SKIP LOCKED
  )
  UPDATE public.calendar_youtube_media a
  SET state = 'deleting', lease_token = gen_random_uuid(), lease_until = now() + interval '5 minutes'
  FROM candidates c WHERE a.id = c.id
  RETURNING a.*;
$$;

ALTER FUNCTION "public"."claim_calendar_youtube_media_cleanup"("p_limit" integer) OWNER TO "postgres";

ALTER TABLE "public"."campaign_trigger_events" DROP CONSTRAINT IF EXISTS "campaign_trigger_events_event_type_check";

ALTER TABLE "public"."campaign_trigger_events" ADD CONSTRAINT campaign_trigger_events_event_type_check CHECK (event_type = ANY(ARRAY[CAST('connection_request' AS text), CAST('message_received' AS text), CAST('post_comment' AS text), CAST('keyword_match' AS text), CAST('signal' AS text), CAST('integration_event' AS text), CAST('list_member_added' AS text), CAST('reply_intent' AS text)]));

ALTER TABLE "public"."csv_import_jobs" ALTER COLUMN "target_list_id" DROP NOT NULL;

ALTER TABLE "public"."csv_import_jobs" ADD COLUMN IF NOT EXISTS source text DEFAULT CAST('csv' AS text) NOT NULL;

ALTER TABLE "public"."csv_import_jobs" ADD COLUMN IF NOT EXISTS options jsonb DEFAULT CAST('{}' AS jsonb) NOT NULL;

ALTER TABLE "public"."csv_import_jobs" ADD COLUMN IF NOT EXISTS results_paths text[] DEFAULT CAST('{}' AS text[]) NOT NULL;

ALTER TABLE "public"."csv_import_jobs" ADD CONSTRAINT csv_import_jobs_source_check CHECK (source = ANY(ARRAY[CAST('csv' AS text), CAST('api' AS text)]));

COMMENT ON COLUMN "public"."csv_import_jobs"."source" IS 'csv = app CSV upload (file updates existing contacts); api = bulk-create-contacts / POST /v1/contacts over 1000 rows (JSONL file, bulk_import_contacts semantics)';

COMMENT ON COLUMN "public"."csv_import_jobs"."options" IS 'API jobs: { dedupe_on_email, log_activity, source }';

COMMENT ON COLUMN "public"."csv_import_jobs"."results_paths" IS 'API jobs: storage paths (csv-imports bucket) of per-row result files, one per worker window';

CREATE OR REPLACE FUNCTION "public"."claim_direct_youtube_first_comment"() RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  job public.direct_youtube_first_comments%ROWTYPE;
BEGIN
  SELECT c.* INTO job FROM public.direct_youtube_first_comments c
  WHERE c.state IN ('queued', 'sending') AND c.due_at <= now() AND c.lease_until <= now()
  ORDER BY c.due_at
  LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN NULL; END IF;
  UPDATE public.direct_youtube_first_comments SET
    lease_token = gen_random_uuid(), lease_until = now() + interval '2 minutes'
  WHERE queue_id = job.queue_id RETURNING * INTO job;
  RETURN to_jsonb(job);
END;
$$;

ALTER FUNCTION "public"."claim_direct_youtube_first_comment"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."claim_direct_youtube_transfer"() RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  item public.publish_queue%ROWTYPE;
  job public.direct_youtube_transfers%ROWTYPE;
BEGIN
  SELECT q.* INTO item
  FROM public.publish_queue AS q
  LEFT JOIN public.direct_youtube_transfers AS t ON t.queue_id = q.id
  WHERE q.organization_id IS NOT NULL
    AND q.status IN ('pending', 'publishing') AND lower(q.platform) = 'youtube'
    AND q.account_id LIKE 'direct:%' AND q.publish_content->>'videoUrl' LIKE 'youtube-media:%'
    AND (
      (q.status = 'pending'
        AND (t.queue_id IS NULL OR t.state = 'failed')
        AND (q.scheduled_for <= now()
          OR (q.publish_content->>'youtubeVisibility' = 'scheduled_public'
            AND q.scheduled_for <= now() + interval '2 hours')))
      OR (q.status = 'publishing'
        AND t.state IN ('uploading', 'processing', 'scheduled')
        AND t.lease_expires_at <= now() AND t.next_attempt_at <= now())
    )
  ORDER BY COALESCE(t.next_attempt_at, '-infinity'::timestamptz), q.scheduled_for
  LIMIT 1
  FOR UPDATE OF q SKIP LOCKED;
  IF NOT FOUND THEN RETURN NULL; END IF;

  -- A user can retry a confirmed safe failure. Once YouTube may have received
  -- the final chunk, the same queue item can never create a second video.
  IF item.status = 'pending' THEN
    UPDATE public.direct_youtube_transfers SET
      state = 'uploading', session_encrypted = NULL, bytes_sent = 0,
      total_bytes = NULL, created_at = now(), next_attempt_at = now()
    WHERE queue_id = item.id AND state = 'failed' AND NOT final_attempted AND video_id IS NULL;
    IF EXISTS (SELECT 1 FROM public.direct_youtube_transfers WHERE queue_id = item.id AND state = 'failed') THEN
      UPDATE public.publish_queue SET status = 'failed',
        last_error = 'YouTube may already have this video. Check YouTube Studio before uploading it again.'
      WHERE id = item.id;
      RETURN NULL;
    END IF;
    INSERT INTO public.direct_youtube_transfers (queue_id, organization_id)
    VALUES (item.id, item.organization_id) ON CONFLICT (queue_id) DO NOTHING;
    UPDATE public.publish_queue SET status = 'publishing', last_error = NULL WHERE id = item.id;
  END IF;

  UPDATE public.direct_youtube_transfers
  SET lease_token = gen_random_uuid(), lease_expires_at = now() + interval '2 minutes'
  WHERE queue_id = item.id AND organization_id = item.organization_id
  RETURNING * INTO job;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('queue', to_jsonb(item), 'transfer', to_jsonb(job));
END;
$$;

ALTER FUNCTION "public"."claim_direct_youtube_transfer"() OWNER TO "postgres";

ALTER TABLE "public"."email_enrollment_jobs" DROP CONSTRAINT IF EXISTS "email_enrollment_jobs_status_check";

ALTER TABLE "public"."email_enrollment_jobs" ADD CONSTRAINT email_enrollment_jobs_status_check CHECK (status = ANY(ARRAY[CAST('queued' AS text), CAST('pending' AS text), CAST('snapshotting' AS text), CAST('running' AS text), CAST('completed' AS text), CAST('failed' AS text), CAST('cancelled' AS text)]));

CREATE OR REPLACE FUNCTION "public"."claim_email_enrollment_job"("p_lease_seconds" integer DEFAULT 180, "p_job_id" "uuid" DEFAULT NULL::"uuid") RETURNS SETOF "public"."email_enrollment_jobs"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_seq UUID;
BEGIN
  FOR v_seq IN
    SELECT DISTINCT q.sequence_id FROM public.email_enrollment_jobs q
    WHERE q.status = 'queued'
      AND NOT EXISTS (
        SELECT 1 FROM public.email_enrollment_jobs a
        WHERE a.sequence_id = q.sequence_id AND a.status IN ('pending','snapshotting','running'))
    LIMIT 20
  LOOP
    PERFORM public.promote_queued_email_enrollment_job(v_seq);
  END LOOP;

  RETURN QUERY
  UPDATE public.email_enrollment_jobs j
  SET lease_until = NOW() + make_interval(secs => p_lease_seconds),
      started_at = COALESCE(j.started_at, NOW()),
      status = CASE WHEN j.status = 'pending' THEN 'snapshotting' ELSE j.status END,
      updated_at = NOW()
  WHERE j.id = (
    SELECT c.id
    FROM public.email_enrollment_jobs c
    WHERE c.status IN ('pending','snapshotting','running')
      AND (c.lease_until IS NULL OR c.lease_until < NOW())
      AND (p_job_id IS NULL OR c.id = p_job_id)
    ORDER BY c.created_at
    LIMIT 1
    FOR UPDATE SKIP LOCKED
  )
  RETURNING j.*;
END;
$$;

CREATE OR REPLACE FUNCTION "public"."claim_gemini_agent_tasks_v1"("p_org" "uuid", "p_user" "uuid", "p_label" "text", "p_limit" integer DEFAULT 1) RETURNS SETOF "public"."agent_tasks"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  IF p_user IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.organization_members m
    WHERE m.organization_id = p_org AND m.user_id = p_user
  ) THEN
    RAISE EXCEPTION 'A current workspace member must sign in to claim personal tasks' USING ERRCODE = '42501';
  END IF;

  UPDATE public.agent_tasks t
     SET status = 'open', attempts = attempts + 1, claim_expires_at = NULL
   WHERE t.organization_id = p_org AND t.subscription_owner_id = p_user
     AND t.kind IN ('research_rows', 'draft_agent')
     AND t.status = 'claimed' AND t.claim_expires_at < now();

  RETURN QUERY
  WITH picked AS (
    SELECT t.id FROM public.agent_tasks t
     WHERE t.organization_id = p_org AND t.subscription_owner_id = p_user
       AND t.status = 'open' AND t.kind IN ('research_rows', 'draft_agent')
     ORDER BY t.due_at ASC NULLS LAST, t.priority DESC, t.created_at ASC, t.id ASC
     LIMIT greatest(1, least(coalesce(p_limit, 1), 5))
       FOR UPDATE OF t SKIP LOCKED
  )
  UPDATE public.agent_tasks t
     SET status = 'claimed',
         claimed_by_label = left(coalesce(nullif(trim(p_label), ''), 'Gemini via Antigravity'), 120),
         claimed_by_user_id = p_user, claimed_at = now(), claim_expires_at = now() + interval '30 minutes'
    FROM picked WHERE t.id = picked.id RETURNING t.*;
END;
$$;

ALTER FUNCTION "public"."claim_gemini_agent_tasks_v1"("p_org" "uuid", "p_user" "uuid", "p_label" "text", "p_limit" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."claim_lead_list_processing_items"("p_limit" integer DEFAULT 10, "p_list_id" "uuid" DEFAULT NULL::"uuid") RETURNS SETOF "public"."lead_list_processing_items"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_want integer := GREATEST(1, LEAST(p_limit, 25));
  v_got integer := 0;
  v_n integer;
  v_lists uuid[];
  v_stages text[];
  v_enabled boolean[];
  v_lines integer;
  v_depth integer;
  v_ids uuid[];
  v_cut boolean;
BEGIN
  UPDATE public.lead_list_processing_items item
  SET status = CASE WHEN item.cancel_requested_at IS NOT NULL THEN 'canceled'
                    WHEN item.pause_requested_at IS NOT NULL THEN 'pending' ELSE 'retry' END,
      stage = CASE WHEN item.cancel_requested_at IS NOT NULL THEN 'canceled' ELSE item.stage END,
      next_attempt_at = NOW(), claimed_at = NULL,
      completed_at = CASE WHEN item.cancel_requested_at IS NOT NULL THEN NOW() ELSE NULL END,
      canceled_at = CASE WHEN item.cancel_requested_at IS NOT NULL THEN NOW() ELSE item.canceled_at END,
      pause_requested_at = NULL,
      last_error = CASE WHEN item.cancel_requested_at IS NOT NULL OR item.pause_requested_at IS NOT NULL THEN NULL
                        ELSE 'Processing lease expired; retrying' END,
      updated_at = NOW()
  WHERE item.status = 'processing' AND item.updated_at < NOW() - INTERVAL '15 minutes';

  INSERT INTO public.lead_list_processing_items (policy_id, organization_id, lead_list_id, contact_id)
  SELECT policy.id, policy.organization_id, policy.lead_list_id, eligible.contact_id
  FROM public.lead_list_processing_policies policy
  JOIN public.lead_lists list ON list.id = policy.lead_list_id AND list.is_smart = TRUE
  CROSS JOIN LATERAL public.smart_list_eligible_contact_ids(policy.lead_list_id) AS eligible(contact_id)
  WHERE policy.enabled = TRUE AND (p_list_id IS NULL OR policy.lead_list_id = p_list_id)
  ON CONFLICT (policy_id, contact_id) DO NOTHING;

  -- The lines that can have work: (list, stage) for every list whose processing is not paused.
  SELECT array_agg(policy.lead_list_id), array_agg(st.stage), array_agg(policy.enabled)
  INTO v_lists, v_stages, v_enabled
  FROM public.lead_list_processing_policies policy
  CROSS JOIN LATERAL public.lead_list_processing_ready_stages(policy.lead_list_id) AS st(stage)
  WHERE policy.paused_at IS NULL AND (p_list_id IS NULL OR policy.lead_list_id = p_list_id);

  v_lines := COALESCE(cardinality(v_lists), 0);
  IF v_lines = 0 THEN RETURN; END IF;
  v_depth := ceil((v_want + 250)::numeric / v_lines)::integer + 1;

  LOOP
    SELECT array_agg(c.id ORDER BY c.stage_turn, c.stage_priority, c.next_attempt_at, c.created_at),
           COALESCE(bool_or(c.line_rows >= v_depth), FALSE)
    INTO v_ids, v_cut
    FROM (
      SELECT x.id, x.next_attempt_at, x.created_at,
        CASE x.stage WHEN 'enrolling' THEN 0 WHEN 'replacement_email_found' THEN 0
          WHEN 'writing_message' THEN 0
          WHEN 'verifying_email' THEN 1 WHEN 'finding_email' THEN 2
          WHEN 'analyzing_icp' THEN 3 WHEN 'failed' THEN 4 WHEN 'queued' THEN 5 ELSE 4 END AS stage_priority,
        ROW_NUMBER() OVER (PARTITION BY x.lead_list_id, x.stage ORDER BY x.next_attempt_at, x.created_at) AS stage_turn,
        count(*) OVER (PARTITION BY x.lead_list_id, x.stage) AS line_rows
      FROM unnest(v_lists, v_stages, v_enabled) AS ln(lead_list_id, stage, enabled)
      CROSS JOIN LATERAL (
        (SELECT item.id, item.lead_list_id, item.stage, item.next_attempt_at, item.created_at
         FROM public.lead_list_processing_items item
         WHERE ln.enabled
           AND item.lead_list_id = ln.lead_list_id AND item.stage = ln.stage
           AND item.status IN ('pending', 'retry') AND item.next_attempt_at <= NOW()
           AND item.pause_requested_at IS NULL
         ORDER BY item.next_attempt_at, item.created_at
         LIMIT v_depth)
        UNION ALL
        (SELECT item.id, item.lead_list_id, item.stage, item.next_attempt_at, item.created_at
         FROM public.lead_list_processing_items item
         WHERE NOT ln.enabled AND item.manual_run
           AND item.lead_list_id = ln.lead_list_id AND item.stage = ln.stage
           AND item.status IN ('pending', 'retry') AND item.next_attempt_at <= NOW()
           AND item.pause_requested_at IS NULL
         ORDER BY item.next_attempt_at, item.created_at
         LIMIT v_depth)
      ) AS x
    ) c;

    EXIT WHEN v_ids IS NULL;

    RETURN QUERY
    WITH locked AS (
      SELECT target.id
      FROM unnest(v_ids) WITH ORDINALITY AS u(id, ord)
      JOIN public.lead_list_processing_items target ON target.id = u.id
      WHERE target.status IN ('pending', 'retry')
      ORDER BY u.ord
      LIMIT v_want - v_got
      FOR UPDATE OF target SKIP LOCKED
    )
    UPDATE public.lead_list_processing_items item
    SET status = 'processing', claimed_at = NOW(), attempts = item.attempts + 1, updated_at = NOW()
    FROM locked WHERE item.id = locked.id AND item.status IN ('pending', 'retry')
    RETURNING item.*;

    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_got := v_got + v_n;
    -- Done when the batch is full, or when no line was cut off (nothing deeper to find).
    EXIT WHEN v_got >= v_want OR NOT v_cut;
    v_depth := v_depth * 8;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION "public"."claim_linkedin_creative_scans"() RETURNS TABLE("organization_id" "uuid", "urls" "text"[], "lease_id" "uuid", "full_scan" boolean)
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  WITH due AS (
    SELECT s.organization_id, s.next_run_at <= now() AS full_scan
    FROM public.linkedin_creative_scan_settings s
    WHERE s.enabled
      AND least(s.next_run_at, s.next_owned_at) <= now()
      AND (s.lease_until IS NULL OR s.lease_until <= now())
    ORDER BY least(s.next_run_at, s.next_owned_at), s.organization_id
    LIMIT 4
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.linkedin_creative_scan_settings s
  SET lease_id = gen_random_uuid(), lease_until = now() + interval '4 minutes', lease_full_scan = due.full_scan
  FROM due
  WHERE s.organization_id = due.organization_id
  RETURNING s.organization_id, CASE WHEN due.full_scan THEN s.urls ELSE '{}'::text[] END,
    s.lease_id, due.full_scan;
$$;

ALTER FUNCTION "public"."claim_linkedin_creative_scans"() OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."list_column_runs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "list_id" "uuid" NOT NULL,
    "column_id" "uuid" NOT NULL,
    "status" "text" DEFAULT 'queued'::"text" NOT NULL,
    "scope" "text" NOT NULL,
    "row_ids" bigint[],
    "row_limit" integer,
    "cursor" bigint DEFAULT 0 NOT NULL,
    "max_row_id" bigint DEFAULT 0 NOT NULL,
    "total_estimate" integer,
    "processed" integer DEFAULT 0 NOT NULL,
    "found" integer DEFAULT 0 NOT NULL,
    "not_found" integer DEFAULT 0 NOT NULL,
    "errors" integer DEFAULT 0 NOT NULL,
    "credits" integer DEFAULT 0 NOT NULL,
    "error" "text",
    "attempts" integer DEFAULT 0 NOT NULL,
    "locked_until" timestamp with time zone,
    "started_at" timestamp with time zone,
    "finished_at" timestamp with time zone,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "filter" "jsonb",
    "except_ids" bigint[],
    "engine" "text" DEFAULT 'api'::"text" NOT NULL,
    "queued" integer DEFAULT 0 NOT NULL,
    "queued_all" boolean DEFAULT false NOT NULL,
    "http_config" "jsonb",
    "dependency_run" boolean DEFAULT false NOT NULL,
    "scheduled" boolean DEFAULT false NOT NULL,
    "outreach_scope" "text",
    "subscription_owner_id" "uuid",
    CONSTRAINT "list_column_runs_engine_check" CHECK (("engine" = ANY (ARRAY['api'::"text", 'agent'::"text"]))),
    CONSTRAINT "list_column_runs_outreach_scope_check" CHECK (("outreach_scope" = ANY (ARRAY['future'::"text", 'existing'::"text"]))),
    CONSTRAINT "list_column_runs_scope_check" CHECK (("scope" = ANY (ARRAY['all'::"text", 'empty'::"text", 'rows'::"text"]))),
    CONSTRAINT "list_column_runs_status_check" CHECK (("status" = ANY (ARRAY['queued'::"text", 'running'::"text", 'done'::"text", 'failed'::"text", 'cancelled'::"text"])))
);

ALTER TABLE "public"."list_column_runs" OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."claim_list_column_run"("p_run_id" "uuid" DEFAULT NULL::"uuid", "p_lease_seconds" integer DEFAULT 150) RETURNS SETOF "public"."list_column_runs"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  RETURN QUERY
  UPDATE public.list_column_runs r
     SET status = 'running',
         locked_until = now() + make_interval(secs => p_lease_seconds),
         started_at = COALESCE(r.started_at, now()),
         attempts = r.attempts + 1,
         updated_at = now()
   WHERE r.id = (
     SELECT id FROM public.list_column_runs
      WHERE status IN ('queued', 'running')
        AND (locked_until IS NULL OR locked_until < now())
        AND (p_run_id IS NULL OR id = p_run_id)
      ORDER BY created_at
      LIMIT 1
      FOR UPDATE SKIP LOCKED)
  RETURNING r.*;
END $$;

ALTER FUNCTION "public"."claim_list_column_run"("p_run_id" "uuid", "p_lease_seconds" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."claim_sequence_send_batch"("p_worker_id" "text", "p_max_orgs" integer DEFAULT 8, "p_per_org" integer DEFAULT 25, "p_lease_seconds" integer DEFAULT 300, "p_exclude_org_ids" "uuid"[] DEFAULT '{}'::"uuid"[]) RETURNS TABLE("enrollment_id" "uuid", "organization_id" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_now timestamptz := now();
BEGIN
  IF p_max_orgs IS NULL OR p_max_orgs <= 0 THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH due_orgs AS (
    SELECT s.organization_id AS org_id, min(d.next_send_at) AS oldest_due
    FROM email_sequences s
    CROSS JOIN LATERAL (
      SELECT e.next_send_at
      FROM email_sequence_enrollments e
      WHERE e.sequence_id = s.id
        AND e.status = 'active'
        AND e.next_send_at <= v_now
      ORDER BY e.next_send_at
      LIMIT 1
    ) d
    WHERE s.status = 'active'
      AND s.organization_id IS NOT NULL
      AND NOT (s.organization_id = ANY (coalesce(p_exclude_org_ids, '{}')))
    GROUP BY s.organization_id
  ),
  candidates AS (
    SELECT o.org_id, o.oldest_due
    FROM due_orgs o
    LEFT JOIN sequence_sender_org_leases l ON l.organization_id = o.org_id
    WHERE l.organization_id IS NULL OR l.leased_until < v_now
    ORDER BY o.oldest_due
    LIMIT p_max_orgs
  ),
  leased AS (
    INSERT INTO sequence_sender_org_leases AS l (organization_id, holder, leased_until, updated_at)
    SELECT c.org_id, p_worker_id, v_now + make_interval(secs => p_lease_seconds), v_now
    FROM candidates c
    ON CONFLICT ON CONSTRAINT sequence_sender_org_leases_pkey DO UPDATE
      SET holder = EXCLUDED.holder,
          leased_until = EXCLUDED.leased_until,
          updated_at = EXCLUDED.updated_at
      WHERE l.leased_until < v_now
    RETURNING l.organization_id AS org_id
  )
  SELECT pick.id, le.org_id
  FROM leased le
  CROSS JOIN LATERAL (
    SELECT r.id
    FROM (
      SELECT d.id, d.next_send_at,
             row_number() OVER (PARTITION BY d.sequence_id ORDER BY d.next_send_at) AS rn
      FROM email_sequences s
      CROSS JOIN LATERAL (
        SELECT e.id, e.sequence_id, e.next_send_at
        FROM email_sequence_enrollments e
        WHERE e.sequence_id = s.id
          AND e.status = 'active'
          AND e.next_send_at <= v_now
        ORDER BY e.next_send_at
        LIMIT p_per_org
      ) d
      WHERE s.organization_id = le.org_id
        AND s.status = 'active'
    ) r
    ORDER BY r.rn, r.next_send_at
    LIMIT p_per_org
  ) pick;
END;
$$;

CREATE OR REPLACE FUNCTION "public"."claim_skool_membership"() RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_email text := auth.jwt() ->> 'email';
BEGIN
  IF v_email IS NULL OR v_email = '' THEN
    RETURN 'no_email';
  END IF;
  RETURN public.apply_skool_membership(v_email);
END;
$$;

ALTER FUNCTION "public"."claim_skool_membership"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."claim_table_http_attempt"("p_run_id" "uuid", "p_row_id" bigint) RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_column_id uuid;
  v_column_key text;
  v_result jsonb;
BEGIN
  SELECT r.column_id, c.key INTO v_column_id, v_column_key
    FROM public.list_column_runs r
    JOIN public.list_columns c ON c.id = r.column_id AND c.list_id = r.list_id AND c.organization_id = r.organization_id
    JOIN public.list_rows target ON target.list_id = r.list_id AND target.organization_id = r.organization_id
   WHERE r.id = p_run_id AND target.id = p_row_id AND r.http_config IS NOT NULL AND r.status = 'running'
   FOR SHARE OF r;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'stopped');
  END IF;

  -- Hold a short transaction lock while distinguishing a retry from an
  -- overlapping run after cancellation. The network request has a 10s deadline.
  PERFORM pg_advisory_xact_lock(hashtextextended(v_column_id::text || '/' || p_row_id::text, 0));
  SELECT result INTO v_result FROM public.table_http_attempts
   WHERE run_id = p_run_id AND row_id = p_row_id;
  IF FOUND THEN
    RETURN jsonb_build_object('status', 'previous', 'result', v_result);
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.table_http_attempts
     WHERE column_id = v_column_id AND row_id = p_row_id
       AND result IS NULL AND started_at > clock_timestamp() - interval '30 seconds'
  ) THEN
    RETURN jsonb_build_object('status', 'busy');
  END IF;

  INSERT INTO public.table_http_attempts (run_id, row_id, column_id)
  VALUES (p_run_id, p_row_id, v_column_id);
  UPDATE public.list_rows
     SET cell_meta = cell_meta || jsonb_build_object(v_column_key, jsonb_build_object(
       'status', 'queued', 'provider', 'HTTP Request', 'at', now(), 'http_attempt', p_run_id
     )), updated_at = now()
   WHERE id = p_row_id;
  RETURN jsonb_build_object('status', 'claimed');
END;
$$;

ALTER FUNCTION "public"."claim_table_http_attempt"("p_run_id" "uuid", "p_row_id" bigint) OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."table_import_jobs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "list_id" "uuid" NOT NULL,
    "source" "text" NOT NULL,
    "filters" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "prompt" "text",
    "status" "text" DEFAULT 'queued'::"text" NOT NULL,
    "cursor" "text",
    "page" integer DEFAULT 0 NOT NULL,
    "total_estimate" integer,
    "max_rows" integer DEFAULT 10000 NOT NULL,
    "rows_fetched" integer DEFAULT 0 NOT NULL,
    "rows_inserted" integer DEFAULT 0 NOT NULL,
    "rows_skipped" integer DEFAULT 0 NOT NULL,
    "error" "text",
    "attempts" integer DEFAULT 0 NOT NULL,
    "locked_until" timestamp with time zone,
    "started_at" timestamp with time zone,
    "finished_at" timestamp with time zone,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "state" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "rows_updated" integer DEFAULT 0 NOT NULL,
    CONSTRAINT "table_import_jobs_max_rows_check" CHECK ((("max_rows" >= 1) AND ("max_rows" <= 2000000))),
    CONSTRAINT "table_import_jobs_source_check" CHECK (("source" = ANY (ARRAY['quickenrich_people'::"text", 'quickenrich_companies'::"text", 'quickenrich_people_at_companies'::"text", 'getleads_people'::"text", 'getleads_companies'::"text", 'getleads_people_at_companies'::"text", 'blitzapi_people'::"text", 'blitzapi_companies'::"text", 'http_api'::"text"]))),
    CONSTRAINT "table_import_jobs_status_check" CHECK (("status" = ANY (ARRAY['queued'::"text", 'running'::"text", 'done'::"text", 'failed'::"text", 'cancelled'::"text"])))
);

ALTER TABLE "public"."table_import_jobs" OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."claim_table_import_job"("p_job_id" "uuid" DEFAULT NULL::"uuid", "p_lease_seconds" integer DEFAULT 150) RETURNS SETOF "public"."table_import_jobs"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  RETURN QUERY
  UPDATE public.table_import_jobs j
     SET status = 'running',
         locked_until = now() + make_interval(secs => p_lease_seconds),
         started_at = COALESCE(j.started_at, now()),
         attempts = j.attempts + 1,
         updated_at = now()
   WHERE j.id = (
     SELECT id FROM public.table_import_jobs
      WHERE status IN ('queued', 'running')
        AND (locked_until IS NULL OR locked_until < now())
        AND (p_job_id IS NULL OR id = p_job_id)
      ORDER BY created_at
      LIMIT 1
      FOR UPDATE SKIP LOCKED)
  RETURNING j.*;
END;
$$;

ALTER FUNCTION "public"."claim_table_import_job"("p_job_id" "uuid", "p_lease_seconds" integer) OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."table_promote_jobs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "list_id" "uuid" NOT NULL,
    "target_list_id" "uuid",
    "sequence_id" "uuid",
    "enrollment_job_id" "uuid",
    "scope" "text" DEFAULT 'rows'::"text" NOT NULL,
    "row_ids" bigint[],
    "filter" "jsonb",
    "except_ids" bigint[],
    "row_limit" integer,
    "mapping" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "require_email" boolean DEFAULT false NOT NULL,
    "status" "text" DEFAULT 'queued'::"text" NOT NULL,
    "cursor" bigint DEFAULT 0 NOT NULL,
    "max_row_id" bigint DEFAULT 0 NOT NULL,
    "total_estimate" integer,
    "processed" integer DEFAULT 0 NOT NULL,
    "created_count" integer DEFAULT 0 NOT NULL,
    "existing_count" integer DEFAULT 0 NOT NULL,
    "skipped_count" integer DEFAULT 0 NOT NULL,
    "invalid_count" integer DEFAULT 0 NOT NULL,
    "error" "text",
    "attempts" integer DEFAULT 0 NOT NULL,
    "locked_until" timestamp with time zone,
    "created_by" "uuid",
    "started_at" timestamp with time zone,
    "finished_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "campaign_id" "uuid",
    "require_linkedin" boolean DEFAULT false NOT NULL,
    "enroll_result" "jsonb",
    "only_unlinked" boolean DEFAULT false NOT NULL,
    CONSTRAINT "table_promote_jobs_scope_check" CHECK (("scope" = ANY (ARRAY['rows'::"text", 'all'::"text"]))),
    CONSTRAINT "table_promote_jobs_status_check" CHECK (("status" = ANY (ARRAY['queued'::"text", 'running'::"text", 'enrolling'::"text", 'done'::"text", 'failed'::"text", 'cancelled'::"text"])))
);

ALTER TABLE "public"."table_promote_jobs" OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."claim_table_promote_job"("p_job_id" "uuid" DEFAULT NULL::"uuid", "p_lease_seconds" integer DEFAULT 150) RETURNS SETOF "public"."table_promote_jobs"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  RETURN QUERY
  UPDATE public.table_promote_jobs j
     SET status = 'running',
         locked_until = now() + make_interval(secs => p_lease_seconds),
         started_at = COALESCE(j.started_at, now()),
         attempts = j.attempts + 1,
         updated_at = now()
   WHERE j.id = (
     SELECT id FROM public.table_promote_jobs
      WHERE status IN ('queued', 'running')
        AND (locked_until IS NULL OR locked_until < now())
        AND (p_job_id IS NULL OR id = p_job_id)
      ORDER BY created_at
      LIMIT 1
      FOR UPDATE SKIP LOCKED)
  RETURNING j.*;
END $$;

ALTER FUNCTION "public"."claim_table_promote_job"("p_job_id" "uuid", "p_lease_seconds" integer) OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."vc_referral_jobs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "source_list_id" "uuid" NOT NULL,
    "portfolio_list_id" "uuid",
    "partners_list_id" "uuid",
    "state" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "max_customers" integer DEFAULT 50 NOT NULL,
    "status" "text" DEFAULT 'queued'::"text" NOT NULL,
    "customers_done" integer DEFAULT 0 NOT NULL,
    "customers_total" integer DEFAULT 0 NOT NULL,
    "investors_found" integer DEFAULT 0 NOT NULL,
    "funds_done" integer DEFAULT 0 NOT NULL,
    "funds_total" integer DEFAULT 0 NOT NULL,
    "portfolio_rows" integer DEFAULT 0 NOT NULL,
    "partner_rows" integer DEFAULT 0 NOT NULL,
    "error" "text",
    "attempts" integer DEFAULT 0 NOT NULL,
    "locked_until" timestamp with time zone,
    "started_at" timestamp with time zone,
    "finished_at" timestamp with time zone,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "vc_referral_jobs_max_customers_check" CHECK ((("max_customers" >= 1) AND ("max_customers" <= 500))),
    CONSTRAINT "vc_referral_jobs_status_check" CHECK (("status" = ANY (ARRAY['queued'::"text", 'running'::"text", 'done'::"text", 'failed'::"text", 'cancelled'::"text"])))
);

ALTER TABLE "public"."vc_referral_jobs" OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."claim_vc_referral_job"("p_job_id" "uuid" DEFAULT NULL::"uuid", "p_lease_seconds" integer DEFAULT 150) RETURNS SETOF "public"."vc_referral_jobs"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  RETURN QUERY
  UPDATE public.vc_referral_jobs j
     SET status = 'running',
         locked_until = now() + make_interval(secs => p_lease_seconds),
         started_at = COALESCE(j.started_at, now()),
         attempts = j.attempts + 1,
         updated_at = now()
   WHERE j.id = (
     SELECT id FROM public.vc_referral_jobs
      WHERE status IN ('queued', 'running')
        AND (locked_until IS NULL OR locked_until < now())
        AND (p_job_id IS NULL OR id = p_job_id)
      ORDER BY created_at
      LIMIT 1
      FOR UPDATE SKIP LOCKED)
  RETURNING j.*;
END;
$$;

ALTER FUNCTION "public"."claim_vc_referral_job"("p_job_id" "uuid", "p_lease_seconds" integer) OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."workflow_runs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "workflow_id" "uuid" NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "version" integer,
    "is_test" boolean DEFAULT false NOT NULL,
    "graph" "jsonb" NOT NULL,
    "trigger_type" "text" NOT NULL,
    "input" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "context" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "status" "text" DEFAULT 'queued'::"text" NOT NULL,
    "next_node" "text",
    "resume_at" timestamp with time zone,
    "error" "text",
    "steps_done" integer DEFAULT 0 NOT NULL,
    "attempts" integer DEFAULT 0 NOT NULL,
    "locked_until" timestamp with time zone,
    "created_by" "uuid",
    "started_at" timestamp with time zone,
    "finished_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "workflow_runs_status_check" CHECK (("status" = ANY (ARRAY['queued'::"text", 'running'::"text", 'waiting'::"text", 'done'::"text", 'failed'::"text", 'cancelled'::"text"])))
);

ALTER TABLE "public"."workflow_runs" OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."claim_workflow_runs"("p_limit" integer DEFAULT 20, "p_lease_seconds" integer DEFAULT 150) RETURNS SETOF "public"."workflow_runs"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  RETURN QUERY
  UPDATE public.workflow_runs r
     SET status = 'running',
         locked_until = now() + make_interval(secs => p_lease_seconds),
         started_at = COALESCE(r.started_at, now()),
         attempts = r.attempts + 1,
         updated_at = now()
   WHERE r.id IN (
     SELECT id FROM public.workflow_runs
      WHERE (status = 'queued')
         OR (status = 'running' AND locked_until < now())
         OR (status = 'waiting' AND resume_at <= now())
      ORDER BY created_at
      LIMIT GREATEST(1, LEAST(p_limit, 100))
      FOR UPDATE SKIP LOCKED)
  RETURNING r.*;
END $$;

ALTER FUNCTION "public"."claim_workflow_runs"("p_limit" integer, "p_lease_seconds" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."clean_table_duplicate_rows"("p_list_id" "uuid", "p_column_id" "uuid", "p_expected_count" bigint DEFAULT NULL::bigint) RETURNS bigint
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  workspace uuid;
  selected_key text;
  duplicate_count bigint;
  deleted_count bigint;
BEGIN
  IF p_expected_count < 0 THEN
    RAISE EXCEPTION 'Invalid duplicate count.' USING ERRCODE = '22023';
  END IF;
  SELECT l.organization_id, c.key INTO workspace, selected_key
  FROM public.table_dedupe_rules rule
  JOIN public.lead_lists l ON l.id = rule.list_id AND l.organization_id = rule.organization_id
  JOIN public.list_columns c ON c.id = rule.column_id AND c.list_id = rule.list_id AND c.organization_id = rule.organization_id
  WHERE rule.list_id = p_list_id AND rule.column_id = p_column_id
    AND l.source_type = 'table' AND l.status IS DISTINCT FROM 'archived';
  IF NOT FOUND THEN RAISE EXCEPTION 'Save the deduplication rule first.' USING ERRCODE = '22023'; END IF;

  IF p_expected_count IS NULL THEN
    SELECT coalesce(sum(group_count - 1), 0)::bigint INTO duplicate_count
    FROM (
      SELECT count(*) AS group_count
      FROM public.list_rows r
      WHERE r.list_id = p_list_id AND r.organization_id = workspace
        AND jsonb_typeof(r.data->selected_key) IN ('string', 'number', 'boolean')
        AND (jsonb_typeof(r.data->selected_key) <> 'string' OR btrim(r.data->>selected_key) <> '')
      GROUP BY r.data->selected_key
    ) grouped;
    RETURN duplicate_count;
  END IF;

  PERFORM 1 FROM public.table_dedupe_rules rule
    WHERE rule.list_id = p_list_id AND rule.column_id = p_column_id AND rule.organization_id = workspace
    FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'The deduplication rule changed. Check duplicates again.' USING ERRCODE = '22023'; END IF;

  -- Lock both the rows to remove and their keepers. The active insert rule
  -- prevents new copies while the cleanup verifies the confirmed count.
  PERFORM r.id FROM public.list_rows r JOIN (
    SELECT r.data->selected_key AS match_value
    FROM public.list_rows r
    WHERE r.list_id = p_list_id AND r.organization_id = workspace
      AND jsonb_typeof(r.data->selected_key) IN ('string', 'number', 'boolean')
      AND (jsonb_typeof(r.data->selected_key) <> 'string' OR btrim(r.data->>selected_key) <> '')
    GROUP BY r.data->selected_key HAVING count(*) > 1
  ) grouped ON r.data->selected_key = grouped.match_value
  WHERE r.list_id = p_list_id AND r.organization_id = workspace
  ORDER BY r.id FOR UPDATE OF r;

  WITH ranked AS (
    SELECT r.id, row_number() OVER (PARTITION BY r.data->selected_key ORDER BY r.id) AS position
    FROM public.list_rows r
    WHERE r.list_id = p_list_id AND r.organization_id = workspace
      AND jsonb_typeof(r.data->selected_key) IN ('string', 'number', 'boolean')
      AND (jsonb_typeof(r.data->selected_key) <> 'string' OR btrim(r.data->>selected_key) <> '')
  ), duplicates AS MATERIALIZED (
    SELECT id FROM ranked WHERE position > 1
  ), counts AS (
    SELECT count(*) AS total FROM duplicates
  ), removed AS (
    DELETE FROM public.list_rows r USING duplicates d, counts
    WHERE r.id = d.id AND r.list_id = p_list_id AND r.organization_id = workspace AND counts.total = p_expected_count
    RETURNING r.id
  )
  SELECT counts.total, (SELECT count(*) FROM removed) INTO duplicate_count, deleted_count FROM counts;
  IF duplicate_count <> p_expected_count THEN
    RAISE EXCEPTION 'The duplicate count changed. Check duplicates again before deleting.' USING ERRCODE = '22023';
  END IF;
  RETURN deleted_count;
END;
$$;

ALTER FUNCTION "public"."clean_table_duplicate_rows"("p_list_id" "uuid", "p_column_id" "uuid", "p_expected_count" bigint) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."collect_table_dependency_reruns"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.table_dependency_reruns (column_id, row_id)
    SELECT c.id, r.id
    FROM dependency_new_rows r
    JOIN public.lead_lists l ON l.id = r.list_id AND l.organization_id = r.organization_id
    JOIN public.list_columns c ON c.list_id = r.list_id AND c.organization_id = r.organization_id
    WHERE l.source_type = 'table' AND l.status IS DISTINCT FROM 'archived'
      AND (c.type = 'formula' OR r.data ?| public.table_rerun_inputs(c.type, c.config))
    ORDER BY c.id, r.id
    ON CONFLICT (column_id, row_id) DO NOTHING;
  ELSE
    INSERT INTO public.table_dependency_reruns (column_id, row_id)
    SELECT c.id, r.id
    FROM dependency_new_rows r
    JOIN dependency_old_rows o ON o.id = r.id
    JOIN public.lead_lists l ON l.id = r.list_id AND l.organization_id = r.organization_id
    JOIN public.list_columns c ON c.list_id = r.list_id AND c.organization_id = r.organization_id
    WHERE r.data IS DISTINCT FROM o.data AND l.source_type = 'table' AND l.status IS DISTINCT FROM 'archived'
      AND EXISTS (
        SELECT 1 FROM unnest(public.table_rerun_inputs(c.type, c.config)) AS changed(key)
        WHERE r.data->changed.key IS DISTINCT FROM o.data->changed.key
      )
    ORDER BY c.id, r.id
    ON CONFLICT (column_id, row_id) DO UPDATE SET run_id = NULL;
  END IF;
  RETURN NULL;
END;
$$;

ALTER FUNCTION "public"."collect_table_dependency_reruns"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."comment_watcher_follow_workflow"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE unipile_campaigns SET status = 'paused' WHERE workflow_id = OLD.id AND status = 'active';
    RETURN OLD;
  END IF;
  UPDATE unipile_campaigns
     SET status = CASE WHEN NEW.status = 'live' AND NEW.archived_at IS NULL AND NEW.trigger_type = 'comment_keyword' THEN 'active'
                       WHEN NEW.live_version IS NULL THEN 'draft' ELSE 'paused' END,
         name = left(NEW.name, 200)
   WHERE workflow_id = NEW.id;
  RETURN NEW;
END $$;

ALTER FUNCTION "public"."comment_watcher_follow_workflow"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."commenter_delivery_label"("p_status" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    AS $$
  SELECT CASE p_status
    WHEN 'pending' THEN 'Not delivered'
    WHEN 'delivering' THEN 'Sending'
    WHEN 'dm_sent' THEN 'Delivered'
    WHEN 'resource_delivered' THEN 'Delivered in comment'
    WHEN 'ai_chatting' THEN 'Delivered, AI chatting'
    WHEN 'awaiting_connection' THEN 'Waiting to connect'
    WHEN 'comment_replied' THEN 'Replied in comment'
    WHEN 'comment_reply_failed' THEN 'Failed'
    WHEN 'dm_failed' THEN 'Failed'
    WHEN 'low_icp' THEN 'Below ICP'
    WHEN 'replied' THEN 'Delivered'
    WHEN 'converted' THEN 'Converted'
    WHEN 'skipped' THEN 'Skipped'
    WHEN 'unresponsive' THEN 'No reply'
    WHEN 'scoring' THEN 'Sending'
    ELSE initcap(replace(coalesce(p_status, ''), '_', ' '))
  END
$$;

ALTER FUNCTION "public"."commenter_delivery_label"("p_status" "text") OWNER TO "postgres";

ALTER TABLE "public"."unipile_leads" DROP CONSTRAINT IF EXISTS "unipile_leads_connection_source_check";

ALTER TABLE "public"."unipile_leads" DROP CONSTRAINT IF EXISTS "unipile_leads_status_check";

ALTER TABLE "public"."unipile_leads" ADD CONSTRAINT unipile_leads_status_check CHECK (status = ANY(ARRAY[CAST('pending' AS text), CAST('delivering' AS text), CAST('dm_sent' AS text), CAST('dm_failed' AS text), CAST('replied' AS text), CAST('converted' AS text), CAST('skipped' AS text), CAST('awaiting_connection' AS text), CAST('comment_replied' AS text), CAST('unresponsive' AS text), CAST('scoring' AS text), CAST('low_icp' AS text), CAST('ai_chatting' AS text), CAST('comment_reply_failed' AS text), CAST('resource_delivered' AS text)]));

CREATE OR REPLACE FUNCTION "public"."commenter_row_data"("p_lead" "public"."unipile_leads") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object(
    'lead_id', p_lead.id,
    'full_name', p_lead.commenter_name,
    'linkedin_url', p_lead.commenter_profile_url,
    'headline', p_lead.commenter_headline,
    'comment', p_lead.comment_text,
    'keyword', p_lead.matched_keyword,
    'source', c.name,
    'post_url', p.post_url,
    'platform', CASE p.provider WHEN 'LINKEDIN' THEN 'LinkedIn' WHEN 'INSTAGRAM' THEN 'Instagram' ELSE p.provider END,
    'commented_at', to_char(p_lead.captured_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI'),
    'delivery', commenter_delivery_label(p_lead.status),
    'replied', CASE WHEN p_lead.replied_at IS NOT NULL OR p_lead.status IN ('replied', 'converted') THEN 'Yes' ELSE 'No' END,
    'reply_text', p_lead.reply_text
  ))
  FROM (SELECT 1) one
  LEFT JOIN unipile_campaigns c ON c.id = p_lead.campaign_id
  LEFT JOIN unipile_monitored_posts p ON p.id = p_lead.post_id
$$;

ALTER FUNCTION "public"."commenter_row_data"("p_lead" "public"."unipile_leads") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."commenter_to_table"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_table      uuid;
  v_row        bigint;
  v_data       jsonb;
  v_contact_id uuid := NEW.crm_contact_id;
  n            integer := 0;
BEGIN
  IF TG_OP = 'INSERT' AND v_contact_id IS NULL THEN
    BEGIN
      v_contact_id := sync_lead_to_crm(NEW.id);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'sync_lead_to_crm failed inside commenter_to_table for lead %: %', NEW.id, SQLERRM;
    END;
  END IF;

  SELECT table_id INTO v_table FROM unipile_campaigns WHERE id = NEW.campaign_id;
  IF v_table IS NULL OR NOT EXISTS (SELECT 1 FROM lead_lists WHERE id = v_table AND coalesce(status, 'active') <> 'archived') THEN
    v_table := commenters_table_for(NEW.organization_id);
  END IF;
  v_data := commenter_row_data(NEW);

  INSERT INTO list_rows (list_id, organization_id, data, dedupe_key, contact_id, created_at)
  VALUES (v_table, NEW.organization_id, v_data, 'lead:' || NEW.id, v_contact_id, coalesce(NEW.captured_at, now()))
  ON CONFLICT (list_id, dedupe_key) DO UPDATE
    SET data = list_rows.data || EXCLUDED.data,
        contact_id = coalesce(EXCLUDED.contact_id, list_rows.contact_id),
        updated_at = now()
  RETURNING id INTO v_row;

  IF TG_OP = 'INSERT' THEN
    INSERT INTO workflow_runs (workflow_id, organization_id, version, graph, trigger_type, input)
    SELECT w.id, w.organization_id, v.version, v.graph, 'comment_keyword',
           jsonb_build_object('lead_id', NEW.id, 'contact_id', v_contact_id, 'list_id', v_table, 'row_id', v_row, 'row', v_data)
      FROM unipile_campaigns c
      JOIN workflows w ON w.id = c.workflow_id AND w.status = 'live' AND w.archived_at IS NULL AND w.trigger_type = 'comment_keyword'
      JOIN workflow_versions v ON v.workflow_id = w.id AND v.version = w.live_version
     WHERE c.id = NEW.campaign_id;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n > 0 THEN PERFORM kick_workflow_runner(); END IF;
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Never let the table copy block capture.
  RAISE WARNING 'commenter_to_table failed for lead %: %', NEW.id, SQLERRM;
  RETURN NEW;
END $$;

ALTER FUNCTION "public"."commenter_to_table"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."commenters_table_for"("p_org" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE v_table uuid;
BEGIN
  SELECT id INTO v_table FROM lead_lists
   WHERE organization_id = p_org AND source_type = 'table' AND coalesce(status, 'active') <> 'archived'
     AND source_config->>'kind' = 'comments'
   ORDER BY created_at LIMIT 1;
  IF v_table IS NULL THEN
    INSERT INTO lead_lists (organization_id, name, description, source_type, source_config, lead_count)
    VALUES (p_org, 'Post commenters',
            'Everyone who commented a keyword on your posts. Workflows with a comment trigger add them here.',
            'table', jsonb_build_object('kind', 'comments'), 0)
    RETURNING id INTO v_table;
    PERFORM ensure_commenter_columns(v_table);
  END IF;
  RETURN v_table;
END $$;

ALTER FUNCTION "public"."commenters_table_for"("p_org" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."commit_finder_table_refresh_page"("p_job_id" "uuid", "p_lease" timestamp with time zone, "p_page" integer, "p_rows" "jsonb", "p_count" integer, "p_next_cursor" "text", "p_total" integer, "p_done" boolean) RETURNS boolean
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $_$
DECLARE
  v_job public.table_import_jobs%ROWTYPE;
  v_inserted integer;
BEGIN
  SELECT * INTO v_job FROM public.table_import_jobs
   WHERE id = p_job_id AND source ~ '^(quickenrich|getleads|blitzapi)_(people|companies)$'
     AND state->>'source_refresh' = 'true'
     AND status = 'running' AND locked_until = p_lease AND locked_until > clock_timestamp() AND page = p_page
   FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF p_count IS NULL OR p_count < jsonb_array_length(p_rows) OR v_job.rows_fetched + p_count > v_job.max_rows THEN
    RAISE EXCEPTION 'Finder refresh page exceeds its configured limits.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.list_rows (list_id, organization_id, data, import_job_id, dedupe_key)
  SELECT v_job.list_id, v_job.organization_id, i.value->'data', v_job.id, i.value->>'key'
  FROM jsonb_array_elements(p_rows) WITH ORDINALITY AS i(value, ordinality)
  WHERE nullif(i.value->>'key', '') IS NOT NULL AND jsonb_typeof(i.value->'data') = 'object'
  ORDER BY i.ordinality
  ON CONFLICT (list_id, dedupe_key) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  UPDATE public.table_import_jobs SET
    cursor = p_next_cursor, page = page + 1, total_estimate = coalesce(p_total, total_estimate),
    rows_fetched = rows_fetched + p_count, rows_inserted = rows_inserted + v_inserted,
    rows_skipped = rows_skipped + p_count - v_inserted, error = NULL, attempts = 0, updated_at = clock_timestamp(),
    status = CASE WHEN p_done THEN 'done' ELSE 'running' END,
    locked_until = CASE WHEN p_done THEN NULL ELSE locked_until END,
    finished_at = CASE WHEN p_done THEN clock_timestamp() ELSE NULL END
  WHERE id = v_job.id;
  RETURN true;
END;
$_$;

ALTER FUNCTION "public"."commit_finder_table_refresh_page"("p_job_id" "uuid", "p_lease" timestamp with time zone, "p_page" integer, "p_rows" "jsonb", "p_count" integer, "p_next_cursor" "text", "p_total" integer, "p_done" boolean) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."commit_http_table_import_page"("p_job_id" "uuid", "p_lease" timestamp with time zone, "p_page" integer, "p_rows" "jsonb", "p_fields" "text"[], "p_fingerprint" "text", "p_next_request" "jsonb", "p_done" boolean) RETURNS boolean
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_job public.table_import_jobs%ROWTYPE;
  v_state public.table_http_import_states%ROWTYPE;
  v_keys jsonb := '{}'::jsonb;
  v_field text;
  v_key text;
  v_name text;
  v_type text;
  v_position integer;
  v_field_count integer;
  v_count integer;
  v_inserted integer;
  v_updated integer := 0;
BEGIN
  -- Cancel and resume use the same job lock. A stale worker never writes after
  -- a lease has expired, another claim, or a previous commit of this page.
  SELECT * INTO v_job FROM public.table_import_jobs
   WHERE id = p_job_id AND source = 'http_api' AND status = 'running'
     AND locked_until = p_lease AND locked_until > clock_timestamp() AND page = p_page
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  SELECT * INTO STRICT v_state FROM public.table_http_import_states WHERE job_id = p_job_id;
  IF p_fingerprint = ANY(v_state.seen_fingerprints) THEN
    RAISE EXCEPTION 'Pagination returned a previously imported page.';
  END IF;
  v_count := jsonb_array_length(p_rows);
  IF v_job.rows_fetched + v_count > v_job.max_rows OR coalesce(cardinality(p_fields), 0) > 250 THEN
    RAISE EXCEPTION 'HTTP import page exceeds its configured limits.';
  END IF;

  -- Coordinates with the list row count trigger and serializes automatic
  -- columns with this job's row commit.
  PERFORM 1 FROM public.lead_lists WHERE id = v_job.list_id AND organization_id = v_job.organization_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  SELECT coalesce(max(position) + 1, 0), count(*) FILTER (WHERE config ? 'http_import_field') INTO v_position, v_field_count
    FROM public.list_columns WHERE list_id = v_job.list_id;
  FOREACH v_field IN ARRAY coalesce(v_state.selected_fields, p_fields) LOOP
    SELECT key INTO v_key FROM public.list_columns
     WHERE list_id = v_job.list_id AND config->>'http_import_field' = v_field
     ORDER BY position LIMIT 1;
    IF NOT FOUND THEN
      IF v_field_count >= 250 THEN
        RAISE EXCEPTION 'The API returned more than 250 fields. Select fields in the import setup.' USING ERRCODE = '22023';
      END IF;
      v_name := left(coalesce(nullif(btrim(v_field), ''), 'Value'), 120);
      v_key := btrim(regexp_replace(lower(v_field), '[^a-z0-9]+', '_', 'g'), '_');
      v_key := CASE
        WHEN v_key IN ('name','full_name','fullname') THEN 'full_name'
        WHEN v_key IN ('first_name','firstname') THEN 'first_name'
        WHEN v_key IN ('last_name','lastname') THEN 'last_name'
        WHEN v_key IN ('job_title', 'title', 'position') THEN 'title'
        WHEN v_key IN ('company','company_name','organization') THEN 'company_name'
        WHEN v_key IN ('company_url','company_domain','domain','website','company_website') THEN 'company_url'
        WHEN v_key IN ('email','work_email') THEN 'email'
        WHEN v_key IN ('linkedin','linkedin_url','profile_url') THEN 'employee_linkedin'
        ELSE left(v_key, 80)
      END;
      IF v_key = '' OR EXISTS (SELECT 1 FROM public.list_columns WHERE list_id = v_job.list_id AND key = v_key) THEN
        v_key := 'http_' || md5(v_field);
      END IF;
      v_type := CASE
        WHEN v_key = 'email' THEN 'email'
        WHEN v_key IN ('company_url', 'employee_linkedin') THEN 'url'
        ELSE 'text'
      END;
      INSERT INTO public.list_columns (list_id, organization_id, key, name, type, config, position)
      VALUES (v_job.list_id, v_job.organization_id, v_key, v_name, v_type, jsonb_build_object('http_import_field', v_field), v_position);
      v_position := v_position + 1;
      v_field_count := v_field_count + 1;
    END IF;
    v_keys := v_keys || jsonb_build_object(v_field, v_key);
  END LOOP;

  IF v_state.refresh_mode IS NOT NULL THEN
    IF NOT (v_keys ? v_state.identity_field) AND v_count > 0 THEN
      RAISE EXCEPTION 'The API did not return the configured source identity field.' USING ERRCODE = '22023';
    END IF;
    SELECT inserted_count, updated_count INTO v_inserted, v_updated
    FROM public.apply_http_table_refresh_rows(
      v_job.list_id, v_job.organization_id, v_job.id, v_state.identity_field, v_state.refresh_mode, p_rows, v_keys
    );
  ELSE
    INSERT INTO public.list_rows (list_id, organization_id, data, import_job_id, dedupe_key)
    SELECT v_job.list_id, v_job.organization_id,
           coalesce((SELECT jsonb_object_agg(v_keys->>field.key, field.value) FROM jsonb_each(item.value) field WHERE v_keys ? field.key), '{}'::jsonb),
           v_job.id, 'http:' || v_job.id::text || ':' || p_page::text || ':' || item.ordinality::text
      FROM jsonb_array_elements(p_rows) WITH ORDINALITY AS item(value, ordinality)
    ON CONFLICT (list_id, dedupe_key) DO NOTHING;
    GET DIAGNOSTICS v_inserted = ROW_COUNT;
  END IF;

  UPDATE public.table_http_import_states
     SET next_request = CASE WHEN p_done THEN '{}'::jsonb ELSE p_next_request END,
         seen_fingerprints = array_append(seen_fingerprints, p_fingerprint)
   WHERE job_id = p_job_id;
  UPDATE public.table_import_jobs
     SET page = page + 1, rows_fetched = rows_fetched + v_count, rows_inserted = rows_inserted + v_inserted,
         rows_updated = rows_updated + v_updated, rows_skipped = rows_skipped + v_count - v_inserted - v_updated, error = NULL, attempts = 0, updated_at = clock_timestamp(),
         status = CASE WHEN p_done THEN 'done' ELSE 'running' END,
         locked_until = CASE WHEN p_done THEN NULL ELSE locked_until END,
         finished_at = CASE WHEN p_done THEN clock_timestamp() ELSE NULL END
   WHERE id = p_job_id;
  RETURN true;
END;
$$;

ALTER FUNCTION "public"."commit_http_table_import_page"("p_job_id" "uuid", "p_lease" timestamp with time zone, "p_page" integer, "p_rows" "jsonb", "p_fields" "text"[], "p_fingerprint" "text", "p_next_request" "jsonb", "p_done" boolean) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."complete_direct_meta_publishing_connection"("p_organization_id" "uuid", "p_user_id" "uuid", "p_provider" "text", "p_completion_hash" "text", "p_accounts" "jsonb") RETURNS boolean
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  IF p_provider NOT IN ('facebook', 'instagram') OR
    jsonb_typeof(p_accounts) IS DISTINCT FROM 'array' OR
    jsonb_array_length(p_accounts) = 0 THEN
    RETURN false;
  END IF;

  DELETE FROM public.direct_publishing_oauth_states
  WHERE organization_id = p_organization_id
    AND user_id = p_user_id
    AND provider = p_provider
    AND completion_hash = p_completion_hash
    AND expires_at > now()
    AND account_payload_encrypted IS NOT NULL;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  INSERT INTO public.direct_publishing_accounts (
    organization_id, provider, remote_id, account_name,
    access_token_encrypted, expires_at, disconnected_at, meta_business_id, meta_config_id
  )
  SELECT p_organization_id, p_provider, account.remote_id, account.account_name,
    account.access_token_encrypted, account.expires_at, NULL, account.meta_business_id,
    account.meta_config_id
  FROM jsonb_to_recordset(p_accounts) AS account(
    remote_id text, account_name text, access_token_encrypted text, expires_at timestamptz,
    meta_business_id text, meta_config_id text
  )
  ORDER BY account.remote_id
  ON CONFLICT (organization_id, provider, remote_id) DO UPDATE SET
    account_name = excluded.account_name,
    access_token_encrypted = excluded.access_token_encrypted,
    expires_at = excluded.expires_at,
    disconnected_at = NULL,
    meta_business_id = excluded.meta_business_id,
    meta_config_id = excluded.meta_config_id;

  RETURN true;
END;
$$;

ALTER FUNCTION "public"."complete_direct_meta_publishing_connection"("p_organization_id" "uuid", "p_user_id" "uuid", "p_provider" "text", "p_completion_hash" "text", "p_accounts" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."complete_direct_publishing"("p_queue_id" "uuid", "p_org" "uuid", "p_post_id" "text") RETURNS boolean
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $_$
BEGIN
  IF p_post_id IS NULL THEN
    RAISE EXCEPTION 'A provider post identifier is required';
  END IF;

  UPDATE public.direct_publishing_attempts
  SET outcome = 'published', remote_post_id = p_post_id
  WHERE queue_id = p_queue_id AND organization_id = p_org AND outcome = 'claimed';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No claimed direct publishing attempt';
  END IF;

  UPDATE public.publish_queue AS q
  SET status = 'published', published_at = now(), last_error = NULL
  WHERE q.id = p_queue_id
    AND q.organization_id = p_org
    AND q.status = 'publishing'
    AND CASE lower(q.platform)
      WHEN 'linkedin' THEN p_post_id ~ '^urn:li:(ugcPost|share):[0-9]+$'
      WHEN 'youtube' THEN p_post_id ~ '^[A-Za-z0-9_-]{11}$'
      WHEN 'facebook' THEN p_post_id ~ '^[0-9]{1,32}(_[0-9]{1,32})?$'
      WHEN 'instagram' THEN p_post_id ~ '^[0-9]{1,32}$'
      ELSE false
    END
    AND EXISTS (
      SELECT 1
      FROM public.direct_publishing_accounts AS a
      WHERE a.organization_id = p_org
        AND a.provider = lower(q.platform)
        AND q.account_id = 'direct:' || a.id::text
    );
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No matching direct publishing queue item or invalid provider post identifier';
  END IF;

  RETURN true;
END;
$_$;

ALTER FUNCTION "public"."complete_direct_publishing"("p_queue_id" "uuid", "p_org" "uuid", "p_post_id" "text") OWNER TO "postgres";

ALTER TABLE "public"."crm_conversations" ADD COLUMN IF NOT EXISTS lead_intent_manually_set_at timestamp with time zone;

CREATE OR REPLACE FUNCTION "public"."contact_open_email_enrollments"("p_contact_id" "uuid") RETURNS TABLE("enrollment_id" "uuid", "sequence_id" "uuid", "lead_id" "uuid", "status" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  WITH target AS (
    SELECT c.id AS contact_id, c.organization_id, lower(trim(c.primary_email)) AS email
    FROM crm_contacts c
    WHERE c.id = p_contact_id
  ),
  contact_leads AS (
    SELECT t.organization_id, t.contact_id AS lead_id FROM target t
    UNION
    SELECT t.organization_id, l.id
    FROM target t JOIN leads l ON l.organization_id = t.organization_id AND l.source_id = t.contact_id
    UNION
    SELECT t.organization_id, l.id
    FROM target t JOIN leads l
      ON l.organization_id = t.organization_id
     AND t.email IS NOT NULL
     AND lower(trim(l.email)) = t.email
  )
  SELECT e.id, e.sequence_id, e.lead_id, e.status::text
  FROM contact_leads cl
  JOIN email_sequence_enrollments e ON e.lead_id = cl.lead_id
  JOIN email_sequences es ON es.id = e.sequence_id AND es.organization_id = cl.organization_id
  WHERE e.status IN ('active', 'paused', 'sender_disconnected');
$$;

ALTER FUNCTION "public"."contact_open_email_enrollments"("p_contact_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."count_table_view_rows"("p_list_id" "uuid", "p_search" "text" DEFAULT ''::"text", "p_filters" "jsonb" DEFAULT '[]'::"jsonb") RETURNS bigint
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $_$
DECLARE
  workspace uuid;
  matching bigint;
BEGIN
  SELECT l.organization_id INTO workspace FROM public.lead_lists l
    WHERE l.id = p_list_id AND l.source_type = 'table' AND l.status IS DISTINCT FROM 'archived';
  IF NOT FOUND THEN RETURN 0; END IF;
  IF jsonb_typeof(p_filters) IS DISTINCT FROM 'array' OR jsonb_array_length(p_filters) > 100 THEN
    RAISE EXCEPTION 'A view can use up to 100 filters.' USING ERRCODE = '22023';
  END IF;

  EXECUTE format('SELECT count(*) FROM public.list_rows WHERE list_id = $1 AND organization_id = $2 AND (%s)',
    public.list_rows_filter_sql(jsonb_build_object('search', p_search, 'filters', p_filters)))
  INTO matching USING p_list_id, workspace;
  RETURN matching;
END;
$_$;

ALTER FUNCTION "public"."count_table_view_rows"("p_list_id" "uuid", "p_search" "text", "p_filters" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."create_email_enrollment_job"("p_org" "uuid", "p_sequence_id" "uuid", "p_list_ids" "uuid"[], "p_filters" "jsonb" DEFAULT NULL::"jsonb", "p_delay_hours" numeric DEFAULT NULL::numeric, "p_created_by" "uuid" DEFAULT NULL::"uuid", "p_contact_ids" "uuid"[] DEFAULT NULL::"uuid"[]) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_job public.email_enrollment_jobs;
  v_lists UUID[] := COALESCE(p_list_ids, '{}'::UUID[]);
  v_filters JSONB := NULLIF(p_filters, '{}'::JSONB);
  v_delay NUMERIC := NULLIF(p_delay_hours, 0);
  v_has_contacts BOOLEAN := COALESCE(cardinality(p_contact_ids), 0) > 0;
  v_live BOOLEAN;
  v_added INTEGER := 0;
  v_next UUID;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('email_enrollment_jobs:' || p_sequence_id::TEXT, 0));

  IF NOT v_has_contacts AND cardinality(v_lists) > 0 THEN
    SELECT * INTO v_job FROM public.email_enrollment_jobs j
    WHERE j.sequence_id = p_sequence_id
      AND j.status IN ('queued','pending','snapshotting','running')
      AND (SELECT array_agg(x ORDER BY x) FROM unnest(j.list_ids) x) = (SELECT array_agg(x ORDER BY x) FROM unnest(v_lists) x)
      AND j.filters IS NOT DISTINCT FROM v_filters
      AND j.delay_hours IS NOT DISTINCT FROM v_delay
    ORDER BY j.created_at DESC
    LIMIT 1;
    IF FOUND THEN
      PERFORM public.kick_email_enrollment_job(v_job.id);
      RETURN jsonb_build_object('jobId', v_job.id, 'status', v_job.status, 'existing', true, 'queued', v_job.status = 'queued');
    END IF;
  END IF;

  v_live := EXISTS (
    SELECT 1 FROM public.email_enrollment_jobs
    WHERE sequence_id = p_sequence_id AND status IN ('pending','snapshotting','running')
  ) OR EXISTS (
    SELECT 1 FROM public.email_enrollment_jobs
    WHERE sequence_id = p_sequence_id AND status = 'queued'
  );

  INSERT INTO public.email_enrollment_jobs
    (organization_id, sequence_id, created_by, list_ids, filters, delay_hours, status, created_at)
  VALUES
    (p_org, p_sequence_id, p_created_by, v_lists, v_filters, v_delay,
     CASE WHEN v_live THEN 'queued' ELSE 'pending' END,
     clock_timestamp())
  RETURNING * INTO v_job;

  IF v_has_contacts THEN
    INSERT INTO public.email_enrollment_job_members (job_id, contact_id)
    SELECT v_job.id, c FROM unnest(p_contact_ids) AS c
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS v_added = ROW_COUNT;
    UPDATE public.email_enrollment_jobs SET total = v_added WHERE id = v_job.id;
  END IF;

  IF NOT v_live THEN
    PERFORM public.kick_email_enrollment_job(v_job.id);
  ELSE
    v_next := public.promote_queued_email_enrollment_job(p_sequence_id);
    IF v_next IS NOT NULL THEN PERFORM public.kick_email_enrollment_job(v_next); END IF;
  END IF;

  RETURN jsonb_build_object('jobId', v_job.id, 'status', v_job.status, 'existing', false, 'queued', v_live);
END;
$$;

CREATE OR REPLACE FUNCTION "public"."create_library_signal_table"("p_org_id" "uuid", "p_name" "text", "p_types" "text"[] DEFAULT NULL::"text"[], "p_countries" "text"[] DEFAULT NULL::"text"[], "p_employee_bands" "text"[] DEFAULT NULL::"text"[], "p_keywords" "text" DEFAULT NULL::"text", "p_since_days" integer DEFAULT 30) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_table uuid;
BEGIN
  IF get_user_org_role(auth.uid(), p_org_id) IS NULL THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;

  INSERT INTO lead_lists (organization_id, name, description, source_type, source_config, lead_count)
  VALUES (
    p_org_id,
    left(coalesce(nullif(btrim(p_name), ''), 'Signal library'), 120),
    'Signals from the public signal library. New ones are added every hour.',
    'table',
    jsonb_build_object(
      'kind', 'signal_library',
      'types', to_jsonb(coalesce(p_types, '{}')),
      'countries', to_jsonb(coalesce(p_countries, '{}')),
      'employee_bands', to_jsonb(coalesce(p_employee_bands, '{}')),
      'keywords', nullif(btrim(coalesce(p_keywords, '')), ''),
      'since_days', LEAST(GREATEST(coalesce(p_since_days, 30), 1), 365)
    ),
    0
  )
  RETURNING id INTO v_table;

  INSERT INTO list_columns (list_id, organization_id, key, name, type, width, hidden, position, config)
  SELECT v_table, p_org_id, c.key, c.name, c.type, c.width, c.hidden, c.pos, '{"source":"signal"}'::jsonb
  FROM (VALUES
    ('company_name',     'Company',          'text', 220, false, 0),
    ('company_url',      'Domain',           'url',  180, false, 1),
    ('signal_type',      'Signal',           'text', 150, false, 2),
    ('signal_detail',    'What happened',    'text', 300, false, 3),
    ('signal_date',      'Signal date',      'text', 120, false, 4),
    ('amount',           'Amount',           'text', 120, false, 5),
    ('evidence_url',     'Evidence',         'url',  180, false, 6),
    ('country',          'Country',          'text', 100, false, 7),
    ('industry',         'Industry',         'text', 200, false, 8),
    ('employee_count',   'Employees',        'text', 120, false, 9),
    ('company_linkedin', 'Company LinkedIn', 'url',  180, false, 10),
    ('why_it_matters',   'Why it matters',   'text', 260, true,  11),
    ('source',           'Source',           'text', 140, true,  12),
    ('detected_at',      'Detected',         'text', 120, true,  13)
  ) AS c(key, name, type, width, hidden, pos)
  ON CONFLICT (list_id, key) DO NOTHING;

  PERFORM sync_library_signal_table(v_table);
  RETURN v_table;
END;
$$;

ALTER FUNCTION "public"."create_library_signal_table"("p_org_id" "uuid", "p_name" "text", "p_types" "text"[], "p_countries" "text"[], "p_employee_bands" "text"[], "p_keywords" "text", "p_since_days" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."create_signal_agent_table"("p_org_id" "uuid", "p_name" "text", "p_prompt" "text", "p_entity" "text" DEFAULT 'companies'::"text", "p_schedule" "text" DEFAULT 'weekly'::"text", "p_max_rows" integer DEFAULT 25) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_table  uuid;
  v_people boolean := p_entity = 'people';
BEGIN
  IF get_user_org_role(auth.uid(), p_org_id) IS NULL THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF nullif(btrim(coalesce(p_prompt, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Describe what the agent should look for';
  END IF;
  IF p_schedule NOT IN ('daily', 'weekly', 'biweekly', 'monthly') THEN
    RAISE EXCEPTION 'Schedule must be daily, weekly, biweekly or monthly';
  END IF;

  INSERT INTO lead_lists (organization_id, name, description, source_type, source_config, lead_count)
  VALUES (
    p_org_id,
    left(coalesce(nullif(btrim(p_name), ''), 'AI signal agent'), 120),
    'An AI agent searches for these signals on a schedule and adds what it finds.',
    'table',
    jsonb_build_object(
      'kind', 'signal_agent',
      'prompt', btrim(p_prompt),
      'entity', CASE WHEN v_people THEN 'people' ELSE 'companies' END,
      'schedule', p_schedule,
      'max_rows', LEAST(GREATEST(coalesce(p_max_rows, 25), 1), 100),
      'next_run_at', now()
    ),
    0
  )
  RETURNING id INTO v_table;

  INSERT INTO list_columns (list_id, organization_id, key, name, type, width, hidden, position, config)
  SELECT v_table, p_org_id, c.key, c.name, c.type, c.width, c.hidden, c.pos, '{"source":"signal_agent"}'::jsonb
  FROM (VALUES
    ('full_name',        'Name',             'text', 200, NOT v_people, 0),
    ('title',            'Title',            'text', 200, NOT v_people, 1),
    ('linkedin_url',     'LinkedIn',         'url',  180, NOT v_people, 2),
    ('company_name',     'Company',          'text', 220, false, 3),
    ('company_url',      'Domain',           'url',  180, false, 4),
    ('signal_type',      'Signal',           'text', 170, false, 5),
    ('signal_detail',    'What happened',    'text', 320, false, 6),
    ('signal_date',      'Signal date',      'text', 120, false, 7),
    ('evidence_url',     'Evidence',         'url',  180, false, 8),
    ('detected_at',      'Found',            'text', 110, false, 9),
    ('company_linkedin', 'Company LinkedIn', 'url',  180, true,  10)
  ) AS c(key, name, type, width, hidden, pos)
  WHERE v_people OR c.key NOT IN ('full_name', 'title', 'linkedin_url')
  ON CONFLICT (list_id, key) DO NOTHING;

  RETURN v_table;
END;
$$;

ALTER FUNCTION "public"."create_signal_agent_table"("p_org_id" "uuid", "p_name" "text", "p_prompt" "text", "p_entity" "text", "p_schedule" "text", "p_max_rows" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."create_signal_table"("p_subscription_ids" "uuid"[], "p_name" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_orgs  uuid[];
  v_table uuid;
  v_id    uuid;
BEGIN
  IF p_subscription_ids IS NULL OR cardinality(p_subscription_ids) = 0 THEN
    RAISE EXCEPTION 'Pick at least one signal';
  END IF;

  SELECT array_agg(DISTINCT organization_id) INTO v_orgs
  FROM pack_subscriptions WHERE id = ANY(p_subscription_ids);
  IF v_orgs IS NULL OR cardinality(v_orgs) <> 1
     OR (SELECT count(*) FROM pack_subscriptions WHERE id = ANY(p_subscription_ids)) <> cardinality(p_subscription_ids) THEN
    RAISE EXCEPTION 'Those signals are not all in one workspace';
  END IF;
  IF get_user_org_role(auth.uid(), v_orgs[1]) IS NULL THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;

  FOREACH v_id IN ARRAY p_subscription_ids LOOP
    v_table := link_signal_table(v_id, v_table, p_name);
  END LOOP;
  RETURN v_table;
END;
$$;

ALTER FUNCTION "public"."create_signal_table"("p_subscription_ids" "uuid"[], "p_name" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."create_table_http_output_columns"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $_$
DECLARE
  definition jsonb;
  output_key text;
  output_name text;
  output_path text;
  next_position integer;
  seen text[] := ARRAY[]::text[];
BEGIN
  IF NEW.type <> 'enrichment' OR NEW.config->>'kind' IS DISTINCT FROM 'http_request'
    OR NEW.config->'response_outputs' IS NULL OR NEW.config->'response_outputs' = 'null'::jsonb THEN
    RETURN NEW;
  END IF;
  IF jsonb_typeof(NEW.config->'response_outputs') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'HTTP response outputs must be an array.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(NEW.config->'response_outputs') > 12 THEN
    RAISE EXCEPTION 'Map up to 12 HTTP response fields.' USING ERRCODE = '22023';
  END IF;

  SELECT coalesce(max(c.position), -1) + 1 INTO next_position FROM public.list_columns c
    WHERE c.organization_id = NEW.organization_id AND c.list_id = NEW.list_id;
  FOR definition IN SELECT * FROM jsonb_array_elements(NEW.config->'response_outputs') LOOP
    output_key := definition->>'key';
    output_name := btrim(definition->>'name');
    output_path := btrim(definition->>'path');
    IF output_key IS NULL OR output_key !~ '^out_[a-f0-9]{24}$' OR output_key = NEW.key OR output_key = ANY(seen)
      OR output_name IS NULL OR length(output_name) NOT BETWEEN 1 AND 120
      OR output_path IS NULL OR length(output_path) NOT BETWEEN 1 AND 256
      OR output_path !~ '^[^[:space:].]+(\.[^[:space:].]+)*$' THEN
      RAISE EXCEPTION 'Each HTTP output needs a distinct column, name, and response path.' USING ERRCODE = '22023';
    END IF;
    seen := array_append(seen, output_key);

    INSERT INTO public.list_columns (list_id, organization_id, key, name, type, config, position, width)
    VALUES (NEW.list_id, NEW.organization_id, output_key, output_name, 'text',
      jsonb_build_object('from_column_id', NEW.id, 'http_output', true), next_position, 190)
    ON CONFLICT (list_id, key) DO UPDATE SET name = EXCLUDED.name
      WHERE list_columns.organization_id = NEW.organization_id
        AND list_columns.config->>'from_column_id' = NEW.id::text
        AND list_columns.config->'http_output' = 'true'::jsonb
        AND list_columns.type = 'text';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The HTTP output column is already used by another field.' USING ERRCODE = '22023';
    END IF;
    next_position := next_position + 1;
  END LOOP;
  RETURN NEW;
END;
$_$;

ALTER FUNCTION "public"."create_table_http_output_columns"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."creative_strategist_tick"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  r record;
  v_since timestamptz;
  v_new integer;
  v_mine integer := 0;
  v_review integer := 0;
BEGIN
  IF to_regclass('public.agent_tasks') IS NULL THEN
    RETURN jsonb_build_object('skipped', 'agent_tasks missing');
  END IF;

  FOR r IN
    SELECT a.organization_id AS org,
           coalesce(s.enabled, true) AS enabled, s.voc_mined_until,
           coalesce(s.voc_batch_min, 20) AS batch_min, coalesce(s.review_every_days, 7) AS every_days
    FROM (SELECT DISTINCT organization_id FROM creative_angles) a
    LEFT JOIN creative_settings s ON s.organization_id = a.organization_id
  LOOP
    CONTINUE WHEN NOT r.enabled;

    v_since := coalesce(r.voc_mined_until, now() - interval '30 days');
    SELECT count(*) INTO v_new FROM (
      SELECT 1 FROM crm_messages m
      JOIN crm_conversations c ON c.id = m.conversation_id AND NOT coalesce(c.is_system, false)
      WHERE m.organization_id = r.org AND m.direction = 'inbound' AND m.created_at > v_since
        AND char_length(coalesce(m.content, '')) >= 25
      LIMIT r.batch_min
    ) x;
    v_new := v_new + (SELECT count(*) FROM (
      SELECT 1 FROM customer_reviews cr WHERE cr.organization_id = r.org AND cr.mined_at IS NULL LIMIT r.batch_min
    ) y);
    IF v_new >= r.batch_min AND NOT EXISTS (
      SELECT 1 FROM agent_tasks t WHERE t.organization_id = r.org AND t.kind = 'mine_voc' AND t.status IN ('open', 'claimed')
    ) THEN
      INSERT INTO agent_tasks (organization_id, kind, subject_type, subject_id, title, due_at, priority, payload, source)
      VALUES (r.org, 'mine_voc', 'organization', r.org, 'Mine new customer replies for voice-of-customer quotes',
              now() + interval '1 day', 0, jsonb_build_object('since', v_since), 'strategist')
      ON CONFLICT DO NOTHING;
      v_mine := v_mine + 1;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM agent_tasks t WHERE t.organization_id = r.org AND t.kind = 'review_performance'
        AND (t.status IN ('open', 'claimed') OR t.created_at > now() - make_interval(days => r.every_days))
    ) AND (
      EXISTS (SELECT 1 FROM creative_tests ct WHERE ct.organization_id = r.org AND ct.status = 'running')
      OR EXISTS (SELECT 1 FROM creative_briefs cb WHERE cb.organization_id = r.org AND cb.status IN ('live', 'in_production'))
    ) THEN
      INSERT INTO agent_tasks (organization_id, kind, subject_type, subject_id, title, due_at, priority, payload, source)
      VALUES (r.org, 'review_performance', 'organization', r.org, 'Weekly creative review: decide tests, log learnings',
              now() + interval '2 days', 5, '{}'::jsonb, 'strategist')
      ON CONFLICT DO NOTHING;
      v_review := v_review + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('mine_voc', v_mine, 'review_performance', v_review);
END $$;

ALTER FUNCTION "public"."creative_strategist_tick"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."creative_touch_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;

ALTER FUNCTION "public"."creative_touch_updated_at"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."decide_signal_table_rows"("p_list_id" "uuid", "p_row_ids" bigint[], "p_except" bigint[] DEFAULT NULL::bigint[], "p_decision" "text" DEFAULT 'approve'::"text") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_list lead_lists%ROWTYPE;
  v_subs uuid[];
  r      record;
  a      record;
  n      integer := 0;
BEGIN
  IF p_decision NOT IN ('approve', 'skip') THEN
    RAISE EXCEPTION 'Decision must be approve or skip';
  END IF;

  SELECT * INTO v_list FROM lead_lists
  WHERE id = p_list_id AND source_type = 'table' AND source_config->>'kind' = 'signal';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Not a signal table';
  END IF;
  IF get_user_org_role(auth.uid(), v_list.organization_id) IS NULL THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;

  SELECT array_agg(DISTINCT x::uuid) INTO v_subs
  FROM jsonb_array_elements_text(
    coalesce(v_list.source_config->'signal_subscription_ids', '[]'::jsonb)
    || coalesce(to_jsonb(v_list.source_config->>'signal_subscription_id'), '[]'::jsonb)
  ) x
  WHERE x IS NOT NULL AND x <> '';

  FOR r IN
    SELECT lr.id, lr.dedupe_key FROM list_rows lr
    WHERE lr.list_id = p_list_id
      AND lr.data->>'signal_status' = 'Needs review'
      AND (p_row_ids IS NULL OR lr.id = ANY(p_row_ids))
      AND NOT (lr.id = ANY(coalesce(p_except, '{}'::bigint[])))
  LOOP
    FOR a IN
      SELECT s.id, s.subscription_id, s.discovered_company_id
      FROM signal_activity_log s
      WHERE s.subscription_id = ANY(coalesce(v_subs, '{}'::uuid[]))
        AND s.outcome = 'review_pending'
        AND (signal_activity_row_key(s) = r.dedupe_key
             OR 'person:' || signal_person_url(s.data) = r.dedupe_key)
    LOOP
      UPDATE signal_activity_log
         SET outcome = CASE p_decision WHEN 'approve' THEN 'enrolled' ELSE 'dropped_below_threshold' END
       WHERE id = a.id AND outcome = 'review_pending';
      IF a.discovered_company_id IS NOT NULL THEN
        UPDATE signal_review_queue
           SET status = CASE p_decision WHEN 'approve' THEN 'approved' ELSE 'rejected' END,
               decided_at = now(), decided_by = auth.uid()
         WHERE subscription_id = a.subscription_id
           AND discovered_company_id = a.discovered_company_id
           AND status = 'pending';
      END IF;
    END LOOP;

    UPDATE list_rows
       SET data = data || jsonb_build_object('signal_status', CASE p_decision WHEN 'approve' THEN 'ICP fit' ELSE 'Skipped' END),
           updated_at = now()
     WHERE id = r.id;
    n := n + 1;
  END LOOP;

  RETURN n;
END;
$$;

ALTER FUNCTION "public"."decide_signal_table_rows"("p_list_id" "uuid", "p_row_ids" bigint[], "p_except" bigint[], "p_decision" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."delete_email_mailboxes"("p_ids" "uuid"[]) RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    SET "statement_timeout" TO '55s'
    AS $$
DECLARE
  v_ids     uuid[];
  v_losers  uuid[];
  v_keepers uuid[];
  v_deleted integer;
BEGIN
  IF p_ids IS NULL OR cardinality(p_ids) = 0 THEN
    RETURN 0;
  END IF;

  IF coalesce(auth.role(), '') = 'service_role' OR session_user = 'postgres' THEN
    SELECT array_agg(id) INTO v_ids FROM email_mailboxes WHERE id = ANY(p_ids);
  ELSE
    SELECT array_agg(id) INTO v_ids
    FROM email_mailboxes
    WHERE id = ANY(p_ids) AND organization_id = get_user_organization_id();
  END IF;

  IF v_ids IS NULL THEN
    RETURN 0;
  END IF;

  UPDATE email_sequence_enrollments SET mailbox_id = NULL WHERE mailbox_id = ANY(v_ids);

  WITH affected AS (
    SELECT DISTINCT contact_id
    FROM crm_conversations
    WHERE mailbox_id = ANY(v_ids) AND channel = 'email' AND contact_id IS NOT NULL
  ), conv AS (
    SELECT c.id, c.contact_id, c.mailbox_id, c.last_message_at
    FROM crm_conversations c
    JOIN affected a ON a.contact_id = c.contact_id
    WHERE c.channel = 'email' AND (c.mailbox_id = ANY(v_ids) OR c.mailbox_id IS NULL)
  ), keep AS (
    SELECT DISTINCT ON (contact_id) contact_id, id AS keep_id
    FROM conv
    WHERE contact_id IN (SELECT contact_id FROM conv GROUP BY contact_id HAVING count(*) > 1)
    ORDER BY contact_id, (mailbox_id IS NULL) DESC, last_message_at DESC NULLS LAST, id
  )
  SELECT array_agg(c.id), array_agg(k.keep_id)
  INTO v_losers, v_keepers
  FROM conv c JOIN keep k USING (contact_id)
  WHERE c.id <> k.keep_id;

  IF v_losers IS NOT NULL THEN
    UPDATE crm_messages t SET conversation_id = m.keep_id
      FROM unnest(v_losers, v_keepers) AS m(loser, keep_id) WHERE t.conversation_id = m.loser;
    UPDATE crm_rule_log t SET conversation_id = m.keep_id
      FROM unnest(v_losers, v_keepers) AS m(loser, keep_id) WHERE t.conversation_id = m.loser;
    UPDATE webhook_incoming_messages t SET conversation_id = m.keep_id
      FROM unnest(v_losers, v_keepers) AS m(loser, keep_id) WHERE t.conversation_id = m.loser;
    UPDATE crm_message_queue t SET conversation_id = m.keep_id
      FROM unnest(v_losers, v_keepers) AS m(loser, keep_id) WHERE t.conversation_id = m.loser;
    UPDATE crm_sequence_enrollments t SET conversation_id = m.keep_id
      FROM unnest(v_losers, v_keepers) AS m(loser, keep_id) WHERE t.conversation_id = m.loser;
    UPDATE crm_handoff_log t SET conversation_id = m.keep_id
      FROM unnest(v_losers, v_keepers) AS m(loser, keep_id) WHERE t.conversation_id = m.loser;
    UPDATE inbox_autopilot_queue t SET conversation_id = m.keep_id
      FROM unnest(v_losers, v_keepers) AS m(loser, keep_id) WHERE t.conversation_id = m.loser;
    UPDATE ghl_appointment_log t SET conversation_id = m.keep_id
      FROM unnest(v_losers, v_keepers) AS m(loser, keep_id) WHERE t.conversation_id = m.loser;
    UPDATE email_sequence_enrollments t SET paused_by_conversation_id = m.keep_id
      FROM unnest(v_losers, v_keepers) AS m(loser, keep_id) WHERE t.paused_by_conversation_id = m.loser;

    UPDATE crm_conversations k
    SET message_count   = coalesce(k.message_count, 0) + s.mc,
        unread_count    = coalesce(k.unread_count, 0) + s.uc,
        last_message_at = greatest(k.last_message_at, s.lm),
        updated_at      = now()
    FROM (
      SELECT m.keep_id,
             sum(coalesce(c.message_count, 0)) AS mc,
             sum(coalesce(c.unread_count, 0))  AS uc,
             max(c.last_message_at)            AS lm
      FROM unnest(v_losers, v_keepers) AS m(loser, keep_id)
      JOIN crm_conversations c ON c.id = m.loser
      GROUP BY m.keep_id
    ) s
    WHERE k.id = s.keep_id;

    DELETE FROM crm_conversations WHERE id = ANY(v_losers);
  END IF;

  DELETE FROM email_mailboxes WHERE id = ANY(v_ids);
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

CREATE OR REPLACE FUNCTION "public"."delete_list_rows"("p_list_id" "uuid", "p_ids" bigint[] DEFAULT NULL::bigint[], "p_filter" "jsonb" DEFAULT NULL::"jsonb", "p_except" bigint[] DEFAULT NULL::bigint[], "p_limit" integer DEFAULT 5000) RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
DECLARE n INTEGER;
BEGIN
  IF p_ids IS NOT NULL THEN
    DELETE FROM public.list_rows WHERE list_id = p_list_id AND id = ANY(p_ids[1:LEAST(p_limit, 5000)]);
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n;
  END IF;
  EXECUTE format(
    'DELETE FROM public.list_rows WHERE id IN (SELECT id FROM public.list_rows WHERE list_id = %L AND (%s) AND NOT (id = ANY(%L::bigint[])) ORDER BY id LIMIT %s)',
    p_list_id, public.list_rows_filter_sql(p_filter), COALESCE(p_except, ARRAY[]::BIGINT[]), LEAST(GREATEST(p_limit, 1), 5000));
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

ALTER FUNCTION "public"."delete_list_rows"("p_list_id" "uuid", "p_ids" bigint[], "p_filter" "jsonb", "p_except" bigint[], "p_limit" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."deliver_table_webhook"("p_list_id" "uuid", "p_secret_hash" "text", "p_body" "text", "p_idempotency_key" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  workspace_id UUID;
  setup public.table_webhooks%ROWTYPE;
  payload JSONB;
  fields JSONB;
  field_keys TEXT[];
  new_column_count INTEGER;
  current_column_count INTEGER;
  delivery_key TEXT;
  delivered_at TIMESTAMPTZ;
  minute_start TIMESTAMPTZ;
  row_id BIGINT;
  row_created BOOLEAN := false;
BEGIN
  -- Reject unknown credentials before acquiring any locks, then recheck after
  -- locking the list so a rotated or disabled secret cannot write a row.
  PERFORM 1 FROM public.table_webhooks WHERE list_id = p_list_id AND secret_hash = p_secret_hash;
  IF FOUND THEN
    SELECT organization_id INTO workspace_id FROM public.lead_lists
      WHERE id = p_list_id AND source_type = 'table' AND status = 'active'
      FOR NO KEY UPDATE;
    SELECT * INTO setup FROM public.table_webhooks WHERE list_id = p_list_id;
  END IF;
  IF workspace_id IS NULL OR setup.secret_hash IS DISTINCT FROM p_secret_hash THEN
    RAISE SQLSTATE 'PT401' USING MESSAGE = 'Invalid webhook or secret.';
  END IF;

  delivered_at := clock_timestamp();
  minute_start := date_trunc('minute', delivered_at);
  IF setup.rate_window = minute_start AND setup.rate_count >= 120 THEN
    RAISE SQLSTATE 'PT429' USING MESSAGE = 'Webhook rate limit reached. Retry in a minute.';
  END IF;

  IF p_body IS NULL OR octet_length(p_body) > 65536 THEN
    RAISE SQLSTATE 'PT413' USING MESSAGE = 'Webhook payloads can be at most 64 KB.';
  END IF;
  BEGIN
    payload := p_body::JSONB;
  EXCEPTION WHEN data_exception THEN
    RAISE SQLSTATE 'PT400' USING MESSAGE = 'Send a valid JSON object.';
  END;
  IF jsonb_typeof(payload) <> 'object' OR payload = '{}'::JSONB THEN
    RAISE SQLSTATE 'PT400' USING MESSAGE = 'Send a non-empty JSON object.';
  END IF;
  IF (SELECT count(*) FROM jsonb_object_keys(payload)) > 50 THEN
    RAISE SQLSTATE 'PT400' USING MESSAGE = 'Send up to 50 top-level fields per request.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_object_keys(payload) AS field(name)
    WHERE btrim(field.name) = '' OR length(field.name) > 80 OR field.name ~ '[[:cntrl:]]'
  ) THEN
    RAISE SQLSTATE 'PT400' USING MESSAGE = 'Field names must contain 1 to 80 characters without control characters.';
  END IF;
  IF p_idempotency_key IS NOT NULL AND (
    length(p_idempotency_key) NOT BETWEEN 1 AND 250 OR p_idempotency_key ~ '[[:cntrl:]]'
  ) THEN
    RAISE SQLSTATE 'PT400' USING MESSAGE = 'Idempotency-Key must contain 1 to 250 characters.';
  END IF;

  SELECT jsonb_object_agg('wh_' || encode(sha256(convert_to(field.key, 'UTF8')), 'hex'), field.value)
    INTO fields FROM jsonb_each(payload) AS field;
  SELECT array_agg(key) INTO field_keys FROM jsonb_object_keys(fields) AS k(key);

  SELECT count(*) FILTER (WHERE config->>'source' = 'table_webhook'),
         cardinality(field_keys) - count(*) FILTER (WHERE key = ANY(field_keys))
    INTO current_column_count, new_column_count
    FROM public.list_columns WHERE list_id = p_list_id;
  IF current_column_count + new_column_count > 100 THEN
    RAISE SQLSTATE 'PT422' USING MESSAGE = 'This table already has the maximum of 100 webhook columns.';
  END IF;

  INSERT INTO public.list_columns (list_id, organization_id, key, name, type, config, position, width)
  SELECT p_list_id, workspace_id, 'wh_' || encode(sha256(convert_to(field.key, 'UTF8')), 'hex'),
         field.key, CASE jsonb_typeof(field.value)
           WHEN 'number' THEN 'number' WHEN 'boolean' THEN 'boolean' ELSE 'text' END,
         jsonb_build_object('source', 'table_webhook', 'field', field.key),
         start_position.last + row_number() OVER (ORDER BY field.key), 160
    FROM jsonb_each(payload) AS field
    CROSS JOIN (
      SELECT COALESCE(max(position), -1) AS last FROM public.list_columns WHERE list_id = p_list_id
    ) AS start_position
    ON CONFLICT (list_id, key) DO NOTHING;

  -- Other column writers also share this table. Never assign webhook values to
  -- a column owned by one of those writers, even if a key collides.
  IF EXISTS (
    SELECT 1 FROM public.list_columns
      WHERE list_id = p_list_id AND key = ANY(field_keys)
        AND (organization_id <> workspace_id OR config->>'source' IS DISTINCT FROM 'table_webhook')
  ) THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'A webhook field conflicts with an existing column.';
  END IF;

  delivery_key := 'webhook:' || CASE WHEN p_idempotency_key IS NULL THEN gen_random_uuid()::TEXT
    ELSE encode(sha256(convert_to(p_idempotency_key, 'UTF8')), 'hex') END;
  IF p_idempotency_key IS NOT NULL THEN
    UPDATE public.list_rows
       SET data = (data - webhook_data_keys) || fields,
           webhook_data_keys = field_keys,
           updated_at = delivered_at
     WHERE list_id = p_list_id AND organization_id = workspace_id AND dedupe_key = delivery_key
       AND webhook_data_keys IS NOT NULL
     RETURNING id INTO row_id;
  END IF;
  IF row_id IS NULL THEN
    INSERT INTO public.list_rows (list_id, organization_id, data, dedupe_key, webhook_data_keys)
      VALUES (p_list_id, workspace_id, fields, delivery_key, field_keys)
      ON CONFLICT (list_id, dedupe_key) DO NOTHING
      RETURNING id INTO row_id;
    IF row_id IS NULL THEN
      RAISE SQLSTATE 'PT409' USING MESSAGE = 'The idempotency key conflicts with an existing row.';
    END IF;
    row_created := true;
  END IF;

  UPDATE public.table_webhooks
     SET last_received_at = delivered_at,
         rate_count = CASE WHEN rate_window = minute_start THEN rate_count + 1 ELSE 1 END,
         rate_window = minute_start
   WHERE list_id = p_list_id;
  RETURN jsonb_build_object('row_id', row_id, 'created', row_created);
END;
$$;

ALTER FUNCTION "public"."deliver_table_webhook"("p_list_id" "uuid", "p_secret_hash" "text", "p_body" "text", "p_idempotency_key" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."dismiss_phishing_warning"("p_conversation_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_org UUID;
  v_contact UUID;
  v_dismissal JSONB;
  v_messages INTEGER := 0;
  v_contact_rows INTEGER := 0;
BEGIN
  SELECT organization_id, contact_id INTO v_org, v_contact
    FROM crm_conversations
   WHERE id = p_conversation_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conversation not found' USING ERRCODE = 'P0002';
  END IF;

  IF auth.role() IS DISTINCT FROM 'service_role'
     AND NOT EXISTS (
       SELECT 1 FROM organization_members om
        WHERE om.user_id = auth.uid() AND om.organization_id = v_org
     )
     AND NOT COALESCE(public.is_super_admin(auth.uid()), false) THEN
    RAISE EXCEPTION 'Not authorized for organization %', v_org USING ERRCODE = '42501';
  END IF;

  v_dismissal := jsonb_build_object('dismissed_at', now(), 'dismissed_by', auth.uid());

  UPDATE crm_conversations
     SET metadata = jsonb_set(metadata, '{phishing_warning}', (metadata -> 'phishing_warning') || v_dismissal)
   WHERE id = p_conversation_id
     AND jsonb_typeof(metadata -> 'phishing_warning') = 'object'
     AND NOT ((metadata -> 'phishing_warning') ? 'dismissed_at');

  UPDATE crm_messages
     SET metadata = jsonb_set(metadata, '{phishing}', (metadata -> 'phishing') || v_dismissal)
   WHERE conversation_id = p_conversation_id
     AND jsonb_typeof(metadata -> 'phishing') = 'object'
     AND NOT ((metadata -> 'phishing') ? 'dismissed_at');
  GET DIAGNOSTICS v_messages = ROW_COUNT;

  IF v_contact IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM crm_messages m
     WHERE m.contact_id = v_contact
       AND jsonb_typeof(m.metadata -> 'phishing') = 'object'
       AND NOT ((m.metadata -> 'phishing') ? 'dismissed_at')
  ) THEN
    UPDATE crm_contacts
       SET tags = array_remove(array_remove(COALESCE(tags, '{}'::text[]), 'hacked-mailbox'), 'phishing'),
           custom_fields = COALESCE(custom_fields, '{}'::jsonb)
             - ARRAY['hacked_mailbox_at', 'phish_subject', 'lure_host', 'phish_kind', 'phish_date', 'phish_card_url']
     WHERE id = v_contact
       AND organization_id = v_org
       AND (
         COALESCE(tags, '{}'::text[]) && ARRAY['hacked-mailbox', 'phishing']
         OR COALESCE(custom_fields, '{}'::jsonb)
              ?| ARRAY['hacked_mailbox_at', 'phish_subject', 'lure_host', 'phish_kind', 'phish_date', 'phish_card_url']
       );
    GET DIAGNOSTICS v_contact_rows = ROW_COUNT;

    DELETE FROM lead_list_members
     WHERE contact_id = v_contact
       AND list_id = (SELECT cyber_leads_list_id FROM organization_settings WHERE organization_id = v_org);

    DELETE FROM cyber_lead_scan_queue WHERE contact_id = v_contact;
  END IF;

  RETURN jsonb_build_object('ok', true, 'messages_dismissed', v_messages, 'contact_cleared', v_contact_rows > 0);
END;
$$;

ALTER FUNCTION "public"."dismiss_phishing_warning"("p_conversation_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."dispatch_csv_import_jobs"() RETURNS SETOF "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_max integer;
  v_running integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('dispatch_csv_import_jobs'));

  SELECT coalesce((SELECT max_running FROM import_queue_settings WHERE id), 6) INTO v_max;
  SELECT count(*) INTO v_running FROM csv_import_jobs WHERE status = 'running';
  IF v_running >= v_max THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH candidates AS (
    SELECT DISTINCT ON (j.organization_id) j.id, j.created_at
    FROM csv_import_jobs j
    WHERE j.status = 'pending'
      AND NOT EXISTS (
        SELECT 1 FROM csv_import_jobs r
        WHERE r.organization_id = j.organization_id AND r.status = 'running'
      )
    ORDER BY j.organization_id, j.created_at
  ),
  picked AS (
    SELECT j.id
    FROM csv_import_jobs j
    JOIN candidates c ON c.id = j.id
    WHERE j.status = 'pending'
    ORDER BY c.created_at
    LIMIT v_max - v_running
    FOR UPDATE OF j SKIP LOCKED
  )
  UPDATE csv_import_jobs j
  SET status = 'running',
      started_at = coalesce(j.started_at, now()),
      updated_at = now(),
      processing_lock_at = NULL
  FROM picked
  WHERE j.id = picked.id
  RETURNING j.id;
END;
$$;

ALTER FUNCTION "public"."dispatch_csv_import_jobs"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."enqueue_auto_run_columns"("p_list_id" "uuid" DEFAULT NULL::"uuid") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  c record;
  n integer := 0;
  v_max bigint;
  v_prev bigint;
  v_has_rules boolean;
  v_due boolean;
  v_engine text;
  v_floor bigint;
  v_destination jsonb;
BEGIN
  FOR c IN
    SELECT col.id, col.list_id, col.organization_id, col.key, col.type, col.config
    FROM list_columns col
    JOIN lead_lists l ON l.id = col.list_id
    WHERE col.config->>'auto_run' = 'true'
      AND col.type IN ('waterfall', 'enrichment', 'ai')
      AND (p_list_id IS NULL OR col.list_id = p_list_id)
      AND l.source_type = 'table'
      AND coalesce(l.status, 'active') <> 'archived'
    FOR NO KEY UPDATE OF col SKIP LOCKED
  LOOP
    CONTINUE WHEN EXISTS (SELECT 1 FROM list_column_runs r WHERE r.column_id = c.id AND r.status IN ('queued', 'running'));
    v_floor := 0;
    IF c.config ? 'outreach_route' THEN
      BEGIN
        v_floor := (c.config->'outreach_route'->>'cutoff')::bigint;
        CONTINUE WHEN v_floor IS NULL OR v_floor < 0;
        v_destination := public.table_outreach_destination(c.organization_id,c.list_id,
          c.config->'outreach_route'->>'kind',(c.config->'outreach_route'->>'destination_id')::uuid);
        CONTINUE WHEN v_destination->>'blocked_reason' IS NOT NULL;
        CONTINUE WHEN NOT EXISTS (SELECT 1 FROM public.workflows w WHERE w.id=(c.config->>'workflow_id')::uuid
          AND w.organization_id=c.organization_id AND w.status='live' AND w.archived_at IS NULL);
      EXCEPTION WHEN OTHERS THEN
        CONTINUE;
      END;
    END IF;
    SELECT max(lr.id) INTO v_max FROM list_rows lr WHERE lr.list_id = c.list_id;
    CONTINUE WHEN v_max IS NULL;
    SELECT max(r.max_row_id) INTO v_prev FROM list_column_runs r WHERE r.column_id = c.id AND r.scope <> 'rows';
    -- A column saved without running waits for its first run (unless made to cover every row from the start).
    CONTINUE WHEN v_prev IS NULL AND coalesce(c.config->>'auto_run_from_start', '') <> 'true';

    v_has_rules := jsonb_typeof(c.config->'run_if'->'filters') = 'array' AND jsonb_array_length(c.config->'run_if'->'filters') > 0;
    CONTINUE WHEN c.config ? 'outreach_route' AND NOT coalesce(v_has_rules,false);
    IF v_has_rules THEN
      BEGIN
        EXECUTE format(
          'SELECT EXISTS (SELECT 1 FROM list_rows WHERE list_id = %L AND id > %L AND (cell_meta->%L) IS NULL AND %s)',
          c.list_id, v_floor, c.key, CASE WHEN c.config ? 'outreach_route'
            THEN public.table_outreach_where(c.config->'outreach_route'->>'kind',c.config->'mapping',c.config->'run_if'->'filters')
            ELSE list_rows_filter_sql(jsonb_build_object('filters', c.config->'run_if'->'filters')) END
        ) INTO v_due;
      EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'enqueue_auto_run_columns: bad run_if on column %: %', c.id, SQLERRM;
        v_due := false;
      END;
    ELSE
      v_due := v_max > coalesce(v_prev, 0);
    END IF;
    CONTINUE WHEN NOT v_due;

    v_engine := 'api';
    IF c.type = 'ai' THEN
      SELECT CASE WHEN o.settings->>'ai_engine' = 'api' THEN 'api' ELSE 'agent' END INTO v_engine
      FROM organizations o WHERE o.id = c.organization_id;
      v_engine := coalesce(v_engine, 'agent');
    END IF;

    -- Rules: from the top, only empty cells that pass them (the worker applies run_if itself).
    -- No rules: cursor = the last run's max_row_id, so only rows added since then.
    INSERT INTO list_column_runs (organization_id, list_id, column_id, scope, cursor, max_row_id, total_estimate, engine, outreach_scope)
    VALUES (c.organization_id, c.list_id, c.id, 'empty', CASE WHEN v_has_rules THEN v_floor ELSE greatest(v_floor, coalesce(v_prev, 0)) END, v_max, NULL, v_engine, CASE WHEN c.config ? 'outreach_route' THEN 'future' ELSE NULL END);
    n := n + 1;
  END LOOP;
  RETURN n;
END;
$$;

ALTER FUNCTION "public"."enqueue_auto_run_columns"("p_list_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."enqueue_direct_youtube_first_comment"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $_$
DECLARE
  remote_video text;
  delay_minutes integer := 0;
  queued_body text := btrim(NEW.publish_content->>'followUpComment');
BEGIN
  IF current_user NOT IN ('service_role', 'postgres', 'supabase_admin')
    OR OLD.status = 'published' OR NEW.status <> 'published'
    OR NEW.organization_id IS NULL OR lower(NEW.platform) <> 'youtube'
    OR NEW.publish_content->>'youtubeVisibility' IS DISTINCT FROM 'scheduled_public'
    OR NEW.account_id !~ '^direct:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    OR queued_body IS NULL OR char_length(queued_body) NOT BETWEEN 1 AND 10000 THEN
    RETURN NEW;
  END IF;
  SELECT video_id INTO remote_video FROM public.direct_youtube_transfers
  WHERE queue_id = NEW.id AND organization_id = NEW.organization_id AND state = 'published';
  IF remote_video IS NULL THEN RETURN NEW; END IF;
  IF NEW.publish_content->>'youtubeCommentDelayMinutes' ~ '^[0-9]{1,4}$' THEN
    delay_minutes := least((NEW.publish_content->>'youtubeCommentDelayMinutes')::integer, 1440);
  END IF;
  INSERT INTO public.direct_youtube_first_comments (queue_id, organization_id, account_id, video_id, body, due_at)
  SELECT NEW.id, NEW.organization_id, account.id, remote_video, queued_body,
    now() + make_interval(mins => delay_minutes)
  FROM public.direct_publishing_accounts AS account
  WHERE account.id = substring(NEW.account_id FROM 8)::uuid
    AND account.organization_id = NEW.organization_id AND account.provider = 'youtube'
  ON CONFLICT (queue_id) DO NOTHING;
  IF FOUND THEN
    NEW.publish_content := jsonb_set(NEW.publish_content, '{youtubeComment}', '{"state":"queued"}');
  END IF;
  RETURN NEW;
END;
$_$;

ALTER FUNCTION "public"."enqueue_direct_youtube_first_comment"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."enqueue_scheduled_signal_columns"() RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_count int;
BEGIN
  WITH due AS (
    SELECT c.id, c.list_id, c.organization_id, l.lead_count,
           CASE WHEN c.type = 'ai' AND coalesce(o.settings->>'ai_engine', '') <> 'api' THEN 'agent' ELSE 'api' END AS engine,
           CASE WHEN c.type = 'enrichment' AND c.config->>'kind' = 'http_request' THEN c.config END AS http_config
    FROM public.list_columns c
    JOIN public.lead_lists l ON l.id = c.list_id AND l.organization_id = c.organization_id
    JOIN public.organizations o ON o.id = c.organization_id
    CROSS JOIN LATERAL (VALUES (public.table_refresh_interval(c.config->>'schedule'))) s(every)
    WHERE c.config->>'schedule' IN ('hourly','daily','weekly','biweekly','monthly','quarterly')
      AND (c.type IN ('signal','ai','waterfall','formula') OR
        (c.type = 'enrichment' AND (c.config->>'kind' IN ('table_lookup','investors')
          OR (c.config->>'kind' = 'http_request' AND c.config->>'method' = 'GET'))))
      AND l.source_type = 'table' AND l.status IS DISTINCT FROM 'archived' AND coalesce(l.lead_count, 0) > 0
      AND o.status IS DISTINCT FROM 'archived' AND NOT coalesce(o.is_suspended, false)
      AND NOT EXISTS (
        SELECT 1 FROM public.list_column_runs r WHERE r.column_id = c.id
        AND (r.status IN ('queued','running') OR (r.scope <> 'rows' AND r.created_at > now() - s.every))
      )
    ORDER BY c.id LIMIT 100
    FOR UPDATE OF c SKIP LOCKED
  )
  INSERT INTO public.list_column_runs (organization_id, list_id, column_id, scope, max_row_id, total_estimate, engine, http_config, scheduled)
  SELECT d.organization_id, d.list_id, d.id, 'all',
         coalesce((SELECT max(r.id) FROM public.list_rows r WHERE r.list_id = d.list_id AND r.organization_id = d.organization_id), 0),
         d.lead_count, d.engine, d.http_config, true
  FROM due d
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

ALTER FUNCTION "public"."enqueue_scheduled_signal_columns"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."enqueue_scheduled_table_source_refreshes"() RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_due record;
  v_result jsonb;
  v_count int := 0;
BEGIN
  FOR v_due IN
    SELECT r.list_id, l.organization_id FROM public.table_source_refreshes r
    JOIN public.lead_lists l ON l.id = r.list_id
    JOIN public.organizations o ON o.id = l.organization_id
    WHERE r.next_refresh_at <= now() AND l.status IS DISTINCT FROM 'archived'
      AND o.status IS DISTINCT FROM 'archived' AND NOT coalesce(o.is_suspended, false)
      AND NOT EXISTS (SELECT 1 FROM public.table_import_jobs j WHERE j.list_id = r.list_id AND j.status IN ('queued','running'))
    ORDER BY r.next_refresh_at, r.list_id LIMIT 10
    FOR UPDATE OF l SKIP LOCKED
  LOOP
    BEGIN
      v_result := public.queue_table_source_refresh(v_due.organization_id, v_due.list_id, NULL, true);
      IF v_result IS NOT NULL AND (v_result->>'already_running')::boolean IS NOT TRUE THEN v_count := v_count + 1; END IF;
    EXCEPTION WHEN SQLSTATE '22023' THEN
      -- A dropped identity column needs a user decision. Disable recurrence
      -- without hiding the config, so this source cannot block other jobs.
      UPDATE public.table_source_refreshes SET schedule = 'off', next_refresh_at = NULL WHERE list_id = v_due.list_id;
    END;
  END LOOP;
  RETURN v_count;
END;
$$;

ALTER FUNCTION "public"."enqueue_scheduled_table_source_refreshes"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."enqueue_table_dependency_runs"() RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  c record;
  ids bigint[];
  new_run uuid;
  queued integer := 0;
BEGIN
  -- Another tick cannot reserve the same pending rows while the run is created.
  IF NOT pg_try_advisory_xact_lock(hashtextextended('table-dependency-runs', 0)) THEN
    RETURN 0;
  END IF;

  DELETE FROM public.table_dependency_reruns d
    USING public.list_columns col, public.lead_lists l
    WHERE col.id = d.column_id AND col.list_id = l.id AND d.run_id IS NULL
      AND (l.status = 'archived' OR (col.type <> 'formula' AND cardinality(public.table_rerun_inputs(col.type, col.config)) = 0));

  FOR c IN
    SELECT col.id, col.list_id, col.organization_id, col.type, col.config,
           CASE WHEN col.type = 'ai' AND coalesce(o.settings->>'ai_engine', '') <> 'api' THEN 'agent' ELSE 'api' END AS engine
    FROM public.list_columns col
    JOIN public.organizations o ON o.id = col.organization_id
    JOIN public.lead_lists l ON l.id = col.list_id AND l.organization_id = col.organization_id
    WHERE l.source_type = 'table' AND l.status IS DISTINCT FROM 'archived'
      AND o.status IS DISTINCT FROM 'archived' AND NOT coalesce(o.is_suspended, false)
      AND (col.type = 'formula' OR cardinality(public.table_rerun_inputs(col.type, col.config)) > 0)
      AND EXISTS (SELECT 1 FROM public.table_dependency_reruns d WHERE d.column_id = col.id AND d.run_id IS NULL)
      AND NOT EXISTS (SELECT 1 FROM public.list_column_runs r WHERE r.column_id = col.id AND r.status IN ('queued', 'running'))
    ORDER BY col.id
    LIMIT 50
    FOR UPDATE OF col SKIP LOCKED
  LOOP
    SELECT array_agg(ready.row_id ORDER BY ready.row_id) INTO ids
    FROM (
      SELECT row_id FROM public.table_dependency_reruns
      WHERE column_id = c.id AND run_id IS NULL ORDER BY row_id LIMIT 1000 FOR UPDATE SKIP LOCKED
    ) ready;
    CONTINUE WHEN ids IS NULL;

    INSERT INTO public.list_column_runs (
      organization_id, list_id, column_id, scope, row_ids, max_row_id, total_estimate, engine, http_config, dependency_run
    )
    VALUES (
      c.organization_id, c.list_id, c.id, 'rows', ids, ids[cardinality(ids)], cardinality(ids), c.engine,
      CASE WHEN c.type = 'enrichment' AND c.config->>'kind' = 'http_request' THEN c.config END, true
    )
    ON CONFLICT DO NOTHING
    RETURNING id INTO new_run;
    CONTINUE WHEN new_run IS NULL;

    UPDATE public.table_dependency_reruns SET run_id = new_run
    WHERE column_id = c.id AND row_id = ANY(ids) AND run_id IS NULL;
    queued := queued + 1;
  END LOOP;
  RETURN queued;
END;
$$;

ALTER FUNCTION "public"."enqueue_table_dependency_runs"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."enqueue_workflows_on_list_member"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE n INTEGER := 0; m INTEGER := 0;
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.workflows w
     WHERE w.status = 'live' AND w.archived_at IS NULL AND w.trigger_type = 'list_member_added'
       AND w.trigger_list_id IN (SELECT DISTINCT list_id FROM new_rows)
  ) THEN
    INSERT INTO public.workflow_runs (workflow_id, organization_id, version, graph, trigger_type, input)
    SELECT w.id, w.organization_id, v.version, v.graph, 'list_member_added',
           jsonb_build_object('contact_id', nr.contact_id, 'list_id', nr.list_id)
      FROM new_rows nr
      JOIN public.workflows w ON w.trigger_list_id = nr.list_id AND w.status = 'live' AND w.archived_at IS NULL AND w.trigger_type = 'list_member_added'
      JOIN public.workflow_versions v ON v.workflow_id = w.id AND v.version = w.live_version;
    GET DIAGNOSTICS n = ROW_COUNT;
  END IF;

  IF EXISTS (SELECT 1 FROM new_rows WHERE position('signal' in lower(COALESCE(source_data ->> 'source', ''))) > 0)
     AND EXISTS (SELECT 1 FROM public.workflows WHERE status = 'live' AND archived_at IS NULL AND trigger_type = 'signal') THEN
    INSERT INTO public.workflow_runs (workflow_id, organization_id, version, graph, trigger_type, input)
    SELECT w.id, w.organization_id, v.version, v.graph, 'signal',
           jsonb_build_object('contact_id', nr.contact_id, 'list_id', nr.list_id, 'source_data', COALESCE(nr.source_data, '{}'::jsonb))
      FROM new_rows nr
      JOIN public.lead_lists l ON l.id = nr.list_id
      JOIN public.workflows w ON w.organization_id = l.organization_id AND w.status = 'live' AND w.archived_at IS NULL AND w.trigger_type = 'signal'
      JOIN public.workflow_versions v ON v.workflow_id = w.id AND v.version = w.live_version
     WHERE position('signal' in lower(COALESCE(nr.source_data ->> 'source', ''))) > 0;
    GET DIAGNOSTICS m = ROW_COUNT;
  END IF;

  IF n + m > 0 THEN PERFORM public.kick_workflow_runner(); END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'enqueue_workflows_on_list_member failed: %', SQLERRM;
  RETURN NULL;
END $$;

ALTER FUNCTION "public"."enqueue_workflows_on_list_member"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."ensure_commenter_columns"("p_table" "uuid") RETURNS "void"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  INSERT INTO list_columns (list_id, organization_id, key, name, type, width, hidden, position, config)
  SELECT l.id, l.organization_id, c.key, c.name, c.type, c.width, c.hidden,
         coalesce((SELECT max(position) + 1 FROM list_columns WHERE list_id = l.id), 0) + c.pos,
         '{"source":"comments"}'::jsonb
  FROM lead_lists l
  CROSS JOIN (VALUES
    ('full_name',     'Name',      'text', 200, false, 0),
    ('linkedin_url',  'Profile',   'url',  180, false, 1),
    ('headline',      'Headline',  'text', 240, false, 2),
    ('comment',       'Comment',   'text', 260, false, 3),
    ('keyword',       'Keyword',   'text', 120, false, 4),
    ('source',        'Source',    'text', 180, false, 5),
    ('post_url',      'Post',      'url',  160, false, 6),
    ('platform',      'Platform',  'text', 110, false, 7),
    ('commented_at',  'Commented', 'text', 140, false, 8),
    ('delivery',      'Delivery',  'text', 170, false, 9),
    ('replied',       'Replied',   'text', 100, false, 10),
    ('reply_text',    'Their reply','text', 260, true, 11)
  ) AS c(key, name, type, width, hidden, pos)
  WHERE l.id = p_table
  ON CONFLICT (list_id, key) DO NOTHING;
$$;

ALTER FUNCTION "public"."ensure_commenter_columns"("p_table" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."ensure_signal_people_columns"("p_table" "uuid", "p_org" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_base integer;
BEGIN
  SELECT coalesce(max(position), -1) + 1 INTO v_base FROM list_columns WHERE list_id = p_table;
  INSERT INTO list_columns (list_id, organization_id, key, name, type, width, hidden, position, config)
  SELECT p_table, p_org, c.key, c.name, c.type, c.width, c.hidden, v_base + c.pos, '{"source":"signal"}'::jsonb
  FROM (VALUES
    ('full_name',        'Name',            'text',   200, false, 0),
    ('title',            'Headline',        'text',   260, false, 1),
    ('linkedin_url',     'LinkedIn',        'url',    200, false, 2),
    ('signal_type',      'Signal',          'text',   170, false, 3),
    ('signal_detail',    'What they did',   'text',   260, false, 4),
    ('comment',          'Comment',         'text',   280, false, 5),
    ('engaged_with',     'Engaged with',    'text',   180, false, 6),
    ('post_url',         'Post',            'url',    180, false, 7),
    ('engagements',      'Engagements',     'number', 120, false, 8),
    ('detected_at',      'Last seen',       'text',   120, false, 9),
    ('icp_score',        'ICP score',       'number', 100, false, 10),
    ('signal_status',    'Status',          'text',   130, false, 11),
    ('icp_reasoning',    'ICP reasoning',   'text',   260, true,  12)
  ) AS c(key, name, type, width, hidden, pos)
  WHERE NOT EXISTS (SELECT 1 FROM list_columns x WHERE x.list_id = p_table AND x.key = c.key);
END;
$$;

ALTER FUNCTION "public"."ensure_signal_people_columns"("p_table" "uuid", "p_org" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."filter_contact_ids_by_criteria"("p_org" "uuid", "p_ids" "uuid"[], "p_criteria" "jsonb") RETURNS "uuid"[]
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_out  uuid[];
  v_rest jsonb;
  v_key  text;
BEGIN
  IF p_ids IS NULL OR cardinality(p_ids) = 0 THEN
    RETURN COALESCE(p_ids, '{}');
  END IF;
  IF p_criteria IS NULL OR p_criteria = '{}'::jsonb THEN
    RETURN p_ids;
  END IF;

  v_rest := p_criteria - 'ai_fit';
  v_key  := public.ai_fit_key(p_criteria -> 'ai_fit' ->> 'text');

  IF v_rest = '{}'::jsonb THEN
    v_out := p_ids;
  ELSE
    -- Candidate pushdown (see 20260807150000): restricting INSIDE the core keeps
    -- this bounded by the input set.
    SELECT ARRAY(
      SELECT public.smart_list_eligible_contacts_for_criteria(p_org, v_rest, p_ids)
    ) INTO v_out;
  END IF;

  IF v_key IS NOT NULL AND cardinality(COALESCE(v_out, '{}')) > 0 THEN
    SELECT ARRAY(
      SELECT f.contact_id
      FROM public.contact_fit_checks f
      WHERE f.contact_id = ANY(v_out)
        AND f.criteria_key = v_key
        AND f.verdict = 'match'
    ) INTO v_out;
  END IF;

  RETURN COALESCE(v_out, '{}');
END;
$$;

COMMENT ON FUNCTION "public"."filter_contact_ids_by_criteria"("p_org" "uuid", "p_ids" "uuid"[], "p_criteria" "jsonb") IS 'Narrows a set of contact ids to those matching SmartListFilterCriteria via the shared smart-list core, then (when ai_fit.text is set) to contacts with a match verdict in contact_fit_checks. Empty criteria returns the input unchanged.';

CREATE OR REPLACE FUNCTION "public"."filter_lead_list_member_rows_core"("p_list_id" "uuid", "p_filters" "jsonb" DEFAULT '{}'::"jsonb", "p_limit" integer DEFAULT NULL::integer, "p_offset" integer DEFAULT 0) RETURNS TABLE("member_id" "uuid", "contact_id" "uuid", "added_at" timestamp with time zone)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    SET "statement_timeout" TO '55s'
    AS $_$
DECLARE
  v_org_id UUID;
  v_search TEXT;
  v_industries TEXT[];
  v_company_sizes TEXT[];
  v_seniorities TEXT[];
  v_departments TEXT[];
  v_technologies TEXT[];
  v_email_verified BOOLEAN;
  v_email_quality TEXT[];
  v_min_email_confidence INTEGER;
  v_email_type TEXT;
  v_has_email BOOLEAN;
  v_countries TEXT[];
  v_cities TEXT[];
  v_has_enrichment_data BOOLEAN;
  v_icp_product_id UUID;
  v_min_icp_score INTEGER;
  v_max_icp_score INTEGER;
  v_min_dm_score INTEGER;
  v_max_dm_score INTEGER;
  v_is_b2b BOOLEAN;
  v_revenue_models TEXT[];
  v_has_outbound_motion BOOLEAN;
  v_hiring_sales_roles BOOLEAN;
  v_has_notion_url BOOLEAN;
  v_seg_firewall TEXT;
  v_ai_analysis_status TEXT;
  v_runs_ads BOOLEAN;
  v_detected_technologies TEXT[];
  v_detected_tech_all BOOLEAN;
  v_excluded_technologies TEXT[];
  v_cq_question TEXT;
  v_cq_min_score NUMERIC;
  v_custom_questions JSONB;
  v_custom_fields JSONB;
  v_contact_fields JSONB;
BEGIN
  SELECT organization_id INTO v_org_id
  FROM public.lead_lists
  WHERE id = p_list_id;

  IF v_org_id IS NULL THEN
    RETURN;
  END IF;

  v_search := p_filters->>'search';
  v_icp_product_id := NULLIF(p_filters->>'icpProductId', '')::UUID;
  v_min_icp_score := NULLIF(p_filters->>'minIcpScore', '')::INTEGER;
  v_max_icp_score := NULLIF(p_filters->>'maxIcpScore', '')::INTEGER;
  v_min_dm_score := NULLIF(p_filters->>'minDmScore', '')::INTEGER;
  v_max_dm_score := NULLIF(p_filters->>'maxDmScore', '')::INTEGER;
  v_email_verified := NULLIF(p_filters->>'emailVerified', '')::BOOLEAN;
  v_min_email_confidence := NULLIF(p_filters->>'minEmailConfidence', '')::INTEGER;
  v_email_type := NULLIF(p_filters->>'emailType', '');
  v_has_email := NULLIF(p_filters->>'hasEmail', '')::BOOLEAN;
  v_has_enrichment_data := NULLIF(p_filters->>'hasEnrichmentData', '')::BOOLEAN;
  v_is_b2b := NULLIF(p_filters->>'isB2b', '')::BOOLEAN;
  v_has_outbound_motion := NULLIF(p_filters->>'hasOutboundMotion', '')::BOOLEAN;
  v_hiring_sales_roles := NULLIF(p_filters->>'hiringSalesRoles', '')::BOOLEAN;
  v_has_notion_url := NULLIF(p_filters->>'hasNotionUrl', '')::BOOLEAN;
  v_seg_firewall := NULLIF(p_filters->>'segFirewall', '');
  v_ai_analysis_status := NULLIF(p_filters->>'aiAnalysisStatus', '');
  v_runs_ads := NULLIF(p_filters->>'runsAds', '')::BOOLEAN;
  v_detected_tech_all := NULLIF(p_filters->>'detectedTechMatchAll', '')::BOOLEAN;
  v_cq_question := NULLIF(p_filters->>'customQuestion', '');
  v_cq_min_score := NULLIF(p_filters->>'customQuestionMinScore', '')::NUMERIC;

  IF jsonb_typeof(p_filters->'customQuestions') = 'array' AND jsonb_array_length(p_filters->'customQuestions') > 0 THEN
    v_custom_questions := p_filters->'customQuestions';
  END IF;
  IF jsonb_typeof(p_filters->'customFieldConditions') = 'array' AND jsonb_array_length(p_filters->'customFieldConditions') > 0 THEN
    v_custom_fields := p_filters->'customFieldConditions';
  END IF;
  IF jsonb_typeof(p_filters->'contactFieldConditions') = 'array' AND jsonb_array_length(p_filters->'contactFieldConditions') > 0 THEN
    v_contact_fields := p_filters->'contactFieldConditions';
  END IF;

  IF v_ai_analysis_status IS NOT NULL
    AND v_ai_analysis_status NOT IN ('not_analyzed', 'analyzing', 'analyzed', 'failed', 'no_data')
  THEN
    v_ai_analysis_status := NULL;
  END IF;

  IF jsonb_typeof(p_filters->'industries') = 'array' AND jsonb_array_length(p_filters->'industries') > 0 THEN
    SELECT ARRAY(SELECT LOWER(jsonb_array_elements_text(p_filters->'industries'))) INTO v_industries;
  END IF;
  IF jsonb_typeof(p_filters->'companySizes') = 'array' AND jsonb_array_length(p_filters->'companySizes') > 0 THEN
    SELECT ARRAY(SELECT LOWER(jsonb_array_elements_text(p_filters->'companySizes'))) INTO v_company_sizes;
  END IF;
  IF jsonb_typeof(p_filters->'seniorities') = 'array' AND jsonb_array_length(p_filters->'seniorities') > 0 THEN
    SELECT ARRAY(SELECT LOWER(jsonb_array_elements_text(p_filters->'seniorities'))) INTO v_seniorities;
  END IF;
  IF jsonb_typeof(p_filters->'departments') = 'array' AND jsonb_array_length(p_filters->'departments') > 0 THEN
    SELECT ARRAY(SELECT LOWER(jsonb_array_elements_text(p_filters->'departments'))) INTO v_departments;
  END IF;
  IF jsonb_typeof(p_filters->'technologies') = 'array' AND jsonb_array_length(p_filters->'technologies') > 0 THEN
    SELECT ARRAY(SELECT jsonb_array_elements_text(p_filters->'technologies')) INTO v_technologies;
  END IF;
  IF jsonb_typeof(p_filters->'detectedTechnologies') = 'array' AND jsonb_array_length(p_filters->'detectedTechnologies') > 0 THEN
    SELECT ARRAY(SELECT jsonb_array_elements_text(p_filters->'detectedTechnologies')) INTO v_detected_technologies;
  END IF;
  IF jsonb_typeof(p_filters->'excludedTechnologies') = 'array' AND jsonb_array_length(p_filters->'excludedTechnologies') > 0 THEN
    SELECT ARRAY(SELECT jsonb_array_elements_text(p_filters->'excludedTechnologies')) INTO v_excluded_technologies;
  END IF;
  IF jsonb_typeof(p_filters->'countries') = 'array' AND jsonb_array_length(p_filters->'countries') > 0 THEN
    SELECT ARRAY(SELECT LOWER(jsonb_array_elements_text(p_filters->'countries'))) INTO v_countries;
  END IF;
  IF jsonb_typeof(p_filters->'cities') = 'array' AND jsonb_array_length(p_filters->'cities') > 0 THEN
    SELECT ARRAY(SELECT LOWER(jsonb_array_elements_text(p_filters->'cities'))) INTO v_cities;
  END IF;
  IF jsonb_typeof(p_filters->'revenueModels') = 'array' AND jsonb_array_length(p_filters->'revenueModels') > 0 THEN
    SELECT ARRAY(SELECT LOWER(jsonb_array_elements_text(p_filters->'revenueModels'))) INTO v_revenue_models;
  END IF;
  IF jsonb_typeof(p_filters->'emailQuality') = 'array' AND jsonb_array_length(p_filters->'emailQuality') > 0 THEN
    SELECT ARRAY(SELECT jsonb_array_elements_text(p_filters->'emailQuality')) INTO v_email_quality;
  END IF;

  RETURN QUERY
  SELECT m.id, m.contact_id, m.added_at
  FROM public.lead_list_members m
  INNER JOIN public.crm_contacts c ON c.id = m.contact_id
  WHERE m.list_id = p_list_id
    AND (v_search IS NULL OR (
      c.display_name ILIKE '%' || v_search || '%'
      OR c.primary_email ILIKE '%' || v_search || '%'
      OR c.company ILIKE '%' || v_search || '%'
      OR c.job_title ILIKE '%' || v_search || '%'
    ))
    AND (v_icp_product_id IS NULL OR EXISTS (
      SELECT 1 FROM public.contact_product_scores cps
      WHERE cps.contact_id = c.id
        AND cps.product_id = v_icp_product_id
        AND cps.organization_id = v_org_id
        AND (v_min_icp_score IS NULL OR cps.icp_score >= v_min_icp_score)
        AND (v_max_icp_score IS NULL OR cps.icp_score <= v_max_icp_score)
        AND (v_min_dm_score IS NULL OR cps.decision_maker_score >= v_min_dm_score)
        AND (v_max_dm_score IS NULL OR cps.decision_maker_score <= v_max_dm_score)
    ))
    AND (v_industries IS NULL OR LOWER(c.enrichment_data->'company'->>'industry') = ANY(v_industries))
    AND (v_company_sizes IS NULL OR LOWER(c.enrichment_data->'company'->>'size') = ANY(v_company_sizes))
    AND (v_seniorities IS NULL OR LOWER(c.enrichment_data->>'seniority') = ANY(v_seniorities))
    AND (v_departments IS NULL OR LOWER(c.enrichment_data->>'department') = ANY(v_departments))
    AND (v_technologies IS NULL OR (c.enrichment_data->'company'->'technologies') @> to_jsonb(v_technologies))
    AND (v_detected_technologies IS NULL OR (
      CASE WHEN v_detected_tech_all
        THEN (c.enrichment_data->'detected_technologies'->'all') ?& v_detected_technologies
        ELSE (c.enrichment_data->'detected_technologies'->'all') ?| v_detected_technologies
      END))
    AND (v_excluded_technologies IS NULL OR NOT (COALESCE(c.enrichment_data->'detected_technologies'->'all', '[]'::jsonb) ?| v_excluded_technologies))
    AND (v_runs_ads IS NULL OR lower(c.enrichment_data->'detected_technologies'->>'runs_paid_ads') = (v_runs_ads)::text)
    AND (v_cq_question IS NULL OR EXISTS (
      SELECT 1 FROM jsonb_array_elements(COALESCE(c.enrichment_data->'custom_analysis', '[]'::jsonb)) e
      WHERE e->>'question' = v_cq_question
        AND COALESCE(TRIM(e->>'answer'), '') <> ''
        AND (v_cq_min_score IS NULL OR ((e->>'score') ~ '^-?[0-9]+(\.[0-9]+)?$' AND (e->>'score')::NUMERIC >= v_cq_min_score))
    ))
    AND (v_custom_questions IS NULL OR NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_custom_questions) cond
      WHERE NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(COALESCE(c.enrichment_data->'custom_analysis', '[]'::jsonb)) e
        WHERE e->>'question' = cond->>'question'
          AND COALESCE(TRIM(e->>'answer'), '') <> ''
          AND (NULLIF(cond->>'minScore','') IS NULL OR ((e->>'score') ~ '^-?[0-9]+(\.[0-9]+)?$' AND (e->>'score')::NUMERIC >= (cond->>'minScore')::NUMERIC))
      )
    ))
    AND (v_custom_fields IS NULL OR NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_custom_fields) cond
      WHERE NOT (
        CASE cond->>'operator'
          WHEN 'has_value' THEN c.custom_fields ? (cond->>'fieldKey')
            AND c.custom_fields->>(cond->>'fieldKey') IS DISTINCT FROM ''
          WHEN 'is_empty' THEN (NOT (c.custom_fields ? (cond->>'fieldKey')))
            OR c.custom_fields->>(cond->>'fieldKey') = ''
          WHEN 'equals' THEN c.custom_fields @> jsonb_build_object(cond->>'fieldKey', cond->>'value')
          WHEN 'contains' THEN c.custom_fields ? (cond->>'fieldKey')
            AND c.custom_fields->>(cond->>'fieldKey') ILIKE '%' || (cond->>'value') || '%'
          ELSE TRUE
        END
      )
    ))
    -- Native-column presence/match conditions. The allowlist lives in the inner
    -- CASE: an unrecognised field name resolves to NULL and therefore fails
    -- has_value / equals / contains and satisfies is_empty, rather than reaching
    -- the query planner as anything caller-controlled.
    AND (v_contact_fields IS NULL OR NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_contact_fields) cond
      WHERE NOT (
        CASE cond->>'operator'
          WHEN 'has_value' THEN COALESCE(TRIM(
            CASE cond->>'field'
              WHEN 'primary_email' THEN c.primary_email
              WHEN 'primary_phone' THEN c.primary_phone
              WHEN 'primary_linkedin_url' THEN c.primary_linkedin_url
              WHEN 'linkedin_bio' THEN c.linkedin_bio
              WHEN 'home_page_text' THEN c.home_page_text
              WHEN 'company' THEN c.company
              WHEN 'company_website' THEN c.company_website
              WHEN 'job_title' THEN c.job_title
              WHEN 'display_name' THEN c.display_name
              WHEN 'first_name' THEN c.first_name
              WHEN 'last_name' THEN c.last_name
              WHEN 'city' THEN c.city
              WHEN 'state' THEN c.state
              WHEN 'country' THEN c.country
              WHEN 'source' THEN c.source
              WHEN 'status' THEN c.status
              ELSE NULL
            END), '') <> ''
          WHEN 'is_empty' THEN COALESCE(TRIM(
            CASE cond->>'field'
              WHEN 'primary_email' THEN c.primary_email
              WHEN 'primary_phone' THEN c.primary_phone
              WHEN 'primary_linkedin_url' THEN c.primary_linkedin_url
              WHEN 'linkedin_bio' THEN c.linkedin_bio
              WHEN 'home_page_text' THEN c.home_page_text
              WHEN 'company' THEN c.company
              WHEN 'company_website' THEN c.company_website
              WHEN 'job_title' THEN c.job_title
              WHEN 'display_name' THEN c.display_name
              WHEN 'first_name' THEN c.first_name
              WHEN 'last_name' THEN c.last_name
              WHEN 'city' THEN c.city
              WHEN 'state' THEN c.state
              WHEN 'country' THEN c.country
              WHEN 'source' THEN c.source
              WHEN 'status' THEN c.status
              ELSE NULL
            END), '') = ''
          WHEN 'equals' THEN LOWER(COALESCE(
            CASE cond->>'field'
              WHEN 'primary_email' THEN c.primary_email
              WHEN 'primary_phone' THEN c.primary_phone
              WHEN 'primary_linkedin_url' THEN c.primary_linkedin_url
              WHEN 'linkedin_bio' THEN c.linkedin_bio
              WHEN 'home_page_text' THEN c.home_page_text
              WHEN 'company' THEN c.company
              WHEN 'company_website' THEN c.company_website
              WHEN 'job_title' THEN c.job_title
              WHEN 'display_name' THEN c.display_name
              WHEN 'first_name' THEN c.first_name
              WHEN 'last_name' THEN c.last_name
              WHEN 'city' THEN c.city
              WHEN 'state' THEN c.state
              WHEN 'country' THEN c.country
              WHEN 'source' THEN c.source
              WHEN 'status' THEN c.status
              ELSE NULL
            END, '')) = LOWER(COALESCE(cond->>'value', ''))
          WHEN 'contains' THEN COALESCE(
            CASE cond->>'field'
              WHEN 'primary_email' THEN c.primary_email
              WHEN 'primary_phone' THEN c.primary_phone
              WHEN 'primary_linkedin_url' THEN c.primary_linkedin_url
              WHEN 'linkedin_bio' THEN c.linkedin_bio
              WHEN 'home_page_text' THEN c.home_page_text
              WHEN 'company' THEN c.company
              WHEN 'company_website' THEN c.company_website
              WHEN 'job_title' THEN c.job_title
              WHEN 'display_name' THEN c.display_name
              WHEN 'first_name' THEN c.first_name
              WHEN 'last_name' THEN c.last_name
              WHEN 'city' THEN c.city
              WHEN 'state' THEN c.state
              WHEN 'country' THEN c.country
              WHEN 'source' THEN c.source
              WHEN 'status' THEN c.status
              ELSE NULL
            END, '') ILIKE '%' || COALESCE(cond->>'value', '') || '%'
          ELSE TRUE
        END
      )
    ))
    AND (v_email_verified IS NULL OR lower(c.enrichment_data->>'emailVerified') = (v_email_verified)::text)
    AND (v_email_quality IS NULL OR (
      ('clean' = ANY(v_email_quality) AND c.email_verified_at IS NOT NULL AND c.email_verification_status = 'valid'
        AND COALESCE(c.email_is_catch_all,false)=false AND COALESCE(c.email_is_role,false)=false AND COALESCE(c.email_is_free,false)=false
        AND COALESCE(c.email_is_disposable,false)=false AND COALESCE(c.email_is_spamtrap,false)=false)
      OR ('risky' = ANY(v_email_quality) AND c.email_verified_at IS NOT NULL AND
        (c.email_verification_status='catch_all' OR c.email_is_catch_all=true OR c.email_is_role=true OR c.email_is_free=true)
        AND COALESCE(c.email_is_disposable,false)=false AND COALESCE(c.email_is_spamtrap,false)=false)
      OR ('failed' = ANY(v_email_quality) AND c.email_verified_at IS NOT NULL AND
        (c.email_verification_status IN ('invalid','disposable','spamtrap','disabled','role_only') OR c.email_is_disposable=true OR c.email_is_spamtrap=true))
      OR ('unverified' = ANY(v_email_quality) AND c.email_verified_at IS NULL)
    ))
    AND (v_min_email_confidence IS NULL OR (CASE WHEN (c.enrichment_data->>'emailConfidence') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (c.enrichment_data->>'emailConfidence')::NUMERIC END) >= v_min_email_confidence)
    AND (v_email_type IS NULL OR c.email_type = v_email_type)
    AND (v_has_email IS NULL
      OR (v_has_email = TRUE AND c.primary_email IS NOT NULL AND c.primary_email != '')
      OR (v_has_email = FALSE AND (c.primary_email IS NULL OR c.primary_email = '')))
    AND (v_countries IS NULL OR LOWER(c.country) = ANY(v_countries))
    AND (v_cities IS NULL OR LOWER(c.city) = ANY(v_cities))
    AND (v_has_enrichment_data IS NULL
      OR (v_has_enrichment_data = TRUE AND c.enrichment_data IS NOT NULL AND c.enrichment_data != '{}'::JSONB)
      OR (v_has_enrichment_data = FALSE AND (c.enrichment_data IS NULL OR c.enrichment_data = '{}'::JSONB)))
    AND (v_is_b2b IS NULL OR lower(c.enrichment_data->>'is_b2b') = (v_is_b2b)::text)
    AND (v_revenue_models IS NULL OR LOWER(c.enrichment_data->>'revenue_model') = ANY(v_revenue_models))
    AND (v_has_outbound_motion IS NULL OR lower(c.enrichment_data->>'has_outbound_motion') = (v_has_outbound_motion)::text)
    AND (v_hiring_sales_roles IS NULL OR lower(c.enrichment_data->>'hiring_sales_roles') = (v_hiring_sales_roles)::text)
    AND (v_has_notion_url IS NULL
      OR (v_has_notion_url = TRUE AND c.notion_preview_url IS NOT NULL AND c.notion_preview_url != '')
      OR (v_has_notion_url = FALSE AND (c.notion_preview_url IS NULL OR c.notion_preview_url = '')))
    AND (v_seg_firewall IS NULL
      OR (v_seg_firewall = 'behind' AND c.seg_provider IS NOT NULL)
      OR (v_seg_firewall = 'clear' AND c.seg_provider IS NULL AND c.seg_checked_at IS NOT NULL)
      OR (v_seg_firewall = 'unchecked' AND c.seg_checked_at IS NULL))
    AND (v_ai_analysis_status IS NULL
      OR (v_ai_analysis_status = 'no_data' AND (
            c.ai_analysis_status = 'failed'
            OR ((c.company_website IS NULL OR c.company_website = '')
              AND (c.primary_linkedin_url IS NULL OR c.primary_linkedin_url = ''))))
      OR (v_ai_analysis_status != 'no_data' AND c.ai_analysis_status = v_ai_analysis_status))
  ORDER BY m.added_at DESC, m.id DESC
  LIMIT p_limit OFFSET COALESCE(p_offset, 0);
END;
$_$;

CREATE OR REPLACE FUNCTION "public"."finish_domain_health_probe"("p_probe_id" "uuid", "p_outcome" "text", "p_trace_status" "text" DEFAULT NULL::"text", "p_diagnostic" "text" DEFAULT NULL::"text", "p_transport" "text" DEFAULT NULL::"text", "p_trace_attempts" integer DEFAULT NULL::integer) RETURNS "text"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_probe public.email_domain_probes%ROWTYPE;
  v_domain public.email_sending_domains%ROWTYPE;
  v_day date;
  v_day_start timestamptz;
  v_day_end timestamptz;
  v_signal text;
  v_transport text;
  v_transition text;
BEGIN
  SELECT d.* INTO v_domain FROM public.email_sending_domains d
    JOIN public.email_domain_probes p ON p.domain_id = d.id AND p.organization_id = d.organization_id
    WHERE p.id = p_probe_id FOR UPDATE OF d;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO v_probe FROM public.email_domain_probes WHERE id = p_probe_id FOR UPDATE;
  IF NOT FOUND OR v_probe.outcome <> 'pending' THEN RETURN NULL; END IF;

  v_transport := coalesce(v_probe.transport, p_transport);
  IF p_outcome IS NULL OR p_outcome NOT IN ('delivered', 'smtp_accepted', 'failed_550', 'spam', 'send_failed', 'no_trace')
    OR (p_outcome = 'delivered' AND NOT coalesce(v_probe.sent_at IS NOT NULL AND v_probe.transport = 'graph' AND lower(btrim(p_trace_status)) = 'delivered', false))
    OR (p_outcome = 'smtp_accepted' AND (v_probe.sent_at IS NULL OR v_probe.transport IS DISTINCT FROM 'smtp')) THEN
    RAISE EXCEPTION 'Unverified probe outcome' USING ERRCODE = '22023';
  END IF;

  UPDATE public.email_domain_probes SET outcome = p_outcome, checked_at = now(), transport = v_transport,
    trace_status = left(p_trace_status, 120), trace_detail = left(p_diagnostic, 2000),
    send_error = CASE WHEN v_probe.sent_at IS NULL THEN left(p_diagnostic, 2000) ELSE send_error END,
    trace_attempts = greatest(trace_attempts, p_trace_attempts)
  WHERE id = p_probe_id;

  v_day := (v_probe.created_at AT TIME ZONE 'UTC')::date;
  v_day_start := v_day::timestamp AT TIME ZONE 'UTC';
  v_day_end := (v_day + 1)::timestamp AT TIME ZONE 'UTC';
  v_signal := CASE WHEN p_outcome = 'delivered' THEN 'delivered_observation' ELSE p_outcome END;
  IF (v_domain.last_probe_recovery_day IS NULL OR v_domain.last_probe_recovery_day < v_day)
    AND (v_domain.last_550_at IS NULL OR v_domain.last_550_at < v_day_start)
    AND EXISTS (
      SELECT 1 FROM public.email_domain_probes p
      WHERE p.domain_id = v_domain.id AND p.organization_id = v_domain.organization_id
        AND p.created_at >= v_day_start AND p.created_at < v_day_end
        AND p.outcome = 'delivered' AND p.transport = 'graph' AND lower(btrim(p.trace_status)) = 'delivered'
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.email_domain_probes p
      WHERE p.domain_id = v_domain.id AND p.organization_id = v_domain.organization_id
        AND p.created_at >= v_day_start
        AND p.outcome IN ('failed_550', 'spam')
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.email_domain_probes p
      WHERE p.domain_id = v_domain.id AND p.organization_id = v_domain.organization_id
        AND p.created_at >= v_day_start AND p.created_at < v_day_end
        AND (p.outcome IN ('pending', 'send_failed', 'no_trace')
          OR (p.outcome = 'delivered' AND NOT coalesce(
              (p.transport = 'graph' AND lower(btrim(p.trace_status)) = 'delivered') OR
              (p.transport = 'smtp' AND p.trace_status = 'SmtpAccepted'), false)))
    )
  THEN
    -- Do not carry pre-fix recovery streaks forward: they may include SMTP ACKs.
    -- No existing health status or sending hold is rewritten on deployment.
    UPDATE public.email_sending_domains SET
      clean_probe_streak = CASE WHEN last_probe_recovery_day IS NULL THEN 0 ELSE clean_probe_streak END,
      last_probe_recovery_day = v_day
    WHERE id = v_domain.id;
    v_transition := public.apply_domain_probe_outcome(v_domain.id, 'delivered', NULL, 'probe_confirmed');
    IF p_outcome <> 'delivered' THEN
      UPDATE public.email_sending_domains SET last_probe_result = p_outcome WHERE id = v_domain.id;
    END IF;
  ELSE
    v_transition := public.apply_domain_probe_outcome(v_domain.id, v_signal, p_diagnostic, 'probe');
  END IF;

  UPDATE public.email_sending_domains SET last_probe_skip_at = NULL, last_probe_skip_reason = NULL
  WHERE id = v_domain.id AND last_probe_skip_at <= v_probe.created_at;
  RETURN v_transition;
END;
$$;

ALTER FUNCTION "public"."finish_domain_health_probe"("p_probe_id" "uuid", "p_outcome" "text", "p_trace_status" "text", "p_diagnostic" "text", "p_transport" "text", "p_trace_attempts" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."finish_linkedin_creative_scan"("p_org" "uuid", "p_lease" "uuid", "p_full_scan" boolean, "p_findings" "jsonb", "p_warning" "text", "p_success" boolean) RETURNS boolean
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  UPDATE public.linkedin_creative_scan_settings
  SET lease_id = NULL,
      lease_until = NULL,
      lease_full_scan = false,
      next_owned_at = now() + interval '15 minutes',
      next_run_at = CASE WHEN p_full_scan THEN now() + interval '1 day' ELSE next_run_at END,
      last_run_at = CASE WHEN p_full_scan AND p_success THEN now() ELSE last_run_at END,
      last_error = CASE WHEN p_full_scan THEN p_warning ELSE last_error END,
      owned_error = CASE WHEN p_full_scan THEN NULL ELSE p_warning END
  WHERE organization_id = p_org AND lease_id = p_lease AND lease_full_scan = p_full_scan AND enabled;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  INSERT INTO public.linkedin_creative_findings (organization_id, source_key, kind, title, url, reason, action)
  SELECT p_org, f.source_key, f.kind, f.title, f.url, f.reason, f.action
  FROM jsonb_to_recordset(p_findings) AS f(source_key text, kind text, title text, url text, reason text, action text)
  ON CONFLICT (organization_id, source_key) DO NOTHING;
  RETURN true;
END;
$$;

ALTER FUNCTION "public"."finish_linkedin_creative_scan"("p_org" "uuid", "p_lease" "uuid", "p_full_scan" boolean, "p_findings" "jsonb", "p_warning" "text", "p_success" boolean) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."finish_table_dependency_reruns"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  DELETE FROM public.table_dependency_reruns WHERE run_id = NEW.id;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."finish_table_dependency_reruns"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."finish_table_http_attempt"("p_run_id" "uuid", "p_row_id" bigint, "p_result" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_column_id uuid;
  v_column_key text;
  v_list_id uuid;
  v_organization_id uuid;
  v_config jsonb;
  v_extra jsonb := '{}'::jsonb;
BEGIN
  UPDATE public.table_http_attempts SET result = p_result
   WHERE run_id = p_run_id AND row_id = p_row_id AND result IS NULL
   RETURNING column_id INTO v_column_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT c.key, r.list_id, r.organization_id, r.http_config INTO v_column_key, v_list_id, v_organization_id, v_config
    FROM public.list_column_runs r JOIN public.list_columns c ON c.id = r.column_id
    AND c.list_id = r.list_id AND c.organization_id = r.organization_id
    WHERE r.id = p_run_id AND c.id = v_column_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_config->>'kind' = 'http_request' AND jsonb_typeof(v_config->'response_outputs') = 'array'
    AND jsonb_typeof(p_result->'extra') = 'object' THEN
    SELECT coalesce(jsonb_object_agg(c.key, p_result->'extra'->c.key), '{}'::jsonb)
      INTO v_extra
      FROM public.list_columns c
      WHERE c.list_id = v_list_id AND c.organization_id = v_organization_id AND c.id <> v_column_id
        AND c.config->>'from_column_id' = v_column_id::text AND c.config->'http_output' = 'true'::jsonb
        AND c.type = 'text' AND p_result->'extra' ? c.key
        AND v_config->'response_outputs' @> jsonb_build_array(jsonb_build_object('key', c.key));
  END IF;

  UPDATE public.list_rows
     SET data = data || jsonb_build_object(v_column_key, p_result->'value') || v_extra,
         cell_meta = cell_meta || jsonb_build_object(v_column_key, p_result->'meta' || jsonb_build_object('http_attempt', p_run_id)),
         updated_at = now()
   WHERE id = p_row_id AND list_id = v_list_id AND organization_id = v_organization_id
     AND cell_meta->v_column_key->>'http_attempt' = p_run_id::text;
END;
$$;

ALTER FUNCTION "public"."finish_table_http_attempt"("p_run_id" "uuid", "p_row_id" bigint, "p_result" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_calendar_youtube_r2"() RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  config jsonb;
BEGIN
  IF to_regnamespace('vault') IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT decrypted_secret::jsonb INTO config
  FROM vault.decrypted_secrets WHERE name = 'aca_calendar_youtube_r2';
  RETURN config;
END;
$$;

ALTER FUNCTION "public"."get_calendar_youtube_r2"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_claude_connection"("p_organization_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_mcp timestamptz;
  v_cli timestamptz;
BEGIN
  IF auth.uid() IS NULL OR public.get_user_org_role(auth.uid(), p_organization_id) IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT max(coalesce(last_used_at, created_at)) INTO v_mcp
  FROM public.mcp_oauth_tokens
  WHERE organization_id = p_organization_id AND revoked_at IS NULL;

  SELECT max(last_used_at) INTO v_cli
  FROM public.api_tokens
  WHERE organization_id = p_organization_id AND revoked_at IS NULL;

  RETURN jsonb_build_object('mcp_last_used_at', v_mcp, 'cli_last_used_at', v_cli);
END;
$$;

ALTER FUNCTION "public"."get_claude_connection"("p_organization_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_concept_scoreboard"("p_org" "uuid", "p_since" timestamp with time zone DEFAULT ("now"() - '90 days'::interval)) RETURNS TABLE("concept_id" "uuid", "posts" integer, "published" integer, "impressions" bigint, "engagements" bigint, "avg_engagement_rate" numeric, "avg_lift" numeric, "best_lift" numeric, "first_published_at" timestamp with time zone)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $_$
  WITH m AS (
    SELECT spm.*, coalesce(spm.engagement_rate,
             (coalesce(spm.likes,0) + coalesce(spm.comments,0) + coalesce(spm.shares,0) + coalesce(spm.saves,0))::numeric
               / nullif(greatest(coalesce(spm.impressions,0), coalesce(spm.views,0)), 0) * 100) AS er
    FROM social_post_metrics spm
    WHERE spm.organization_id = p_org AND spm.status = 'synced' AND spm.published_at >= now() - interval '180 days'
  ),
  baseline AS (
    SELECT account_id, platform, percentile_cont(0.5) WITHIN GROUP (ORDER BY er)::numeric AS med
    FROM m WHERE published_at >= now() - interval '90 days' AND er IS NOT NULL
    GROUP BY account_id, platform
    HAVING count(*) >= 3
  ),
  post_concept AS (
    SELECT pq.id AS queue_id, cc.id AS concept_id
    FROM creative_concepts cc
    JOIN publish_queue pq ON pq.post_group_id = cc.post_group_id AND pq.organization_id = p_org
    WHERE cc.organization_id = p_org AND cc.post_group_id IS NOT NULL
    UNION
    SELECT pq.id, ci.creative_concept_id
    FROM publish_queue pq
    LEFT JOIN content_outputs co ON co.id = pq.output_id AND co.organization_id = p_org
    JOIN content_ideas ci ON ci.id = coalesce(
      CASE WHEN pq.publish_content->'slot'->>'idea_id' ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
           THEN (pq.publish_content->'slot'->>'idea_id')::uuid END, co.idea_id)
      AND ci.organization_id = p_org
    WHERE pq.organization_id = p_org AND ci.creative_concept_id IS NOT NULL
  ),
  rows AS (
    SELECT DISTINCT ON (pc.queue_id) pc.concept_id, pq.status, pq.published_at,
      m.impressions, m.views, m.er,
      coalesce(m.likes,0) + coalesce(m.comments,0) + coalesce(m.shares,0) + coalesce(m.saves,0) AS eng,
      m.er / nullif(b.med, 0) AS lift
    FROM post_concept pc
    JOIN publish_queue pq ON pq.id = pc.queue_id
    LEFT JOIN m ON m.queue_id = pc.queue_id AND m.published_at >= p_since
    LEFT JOIN baseline b ON b.account_id = m.account_id AND b.platform = m.platform
    ORDER BY pc.queue_id, pc.concept_id
  )
  SELECT r.concept_id, count(*)::int, (count(*) FILTER (WHERE r.status = 'published'))::int,
    coalesce(sum(greatest(coalesce(r.impressions,0), coalesce(r.views,0))), 0)::bigint, coalesce(sum(r.eng), 0)::bigint,
    round(avg(r.er), 3), round(avg(r.lift), 2), round(max(r.lift), 2), min(r.published_at)
  FROM rows r GROUP BY r.concept_id;
$_$;

ALTER FUNCTION "public"."get_concept_scoreboard"("p_org" "uuid", "p_since" timestamp with time zone) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_contact_filter_values"("p_organization_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    SET "statement_timeout" TO '15s'
    AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL OR public.get_user_org_role(auth.uid(), p_organization_id) IS NULL THEN
    RETURN NULL;
  END IF;

  WITH RECURSIVE
  ind(k, v) AS (
    (SELECT lower((enrichment_data->'company')->>'industry'), (enrichment_data->'company')->>'industry'
       FROM crm_contacts
      WHERE organization_id = p_organization_id
        AND (enrichment_data->'company')->>'industry' IS NOT NULL
      ORDER BY lower((enrichment_data->'company')->>'industry') LIMIT 1)
    UNION ALL
    SELECT n.k, n.v FROM ind,
      LATERAL (SELECT lower((c.enrichment_data->'company')->>'industry') AS k, (c.enrichment_data->'company')->>'industry' AS v
                 FROM crm_contacts c
                WHERE c.organization_id = p_organization_id
                  AND (c.enrichment_data->'company')->>'industry' IS NOT NULL
                  AND lower((c.enrichment_data->'company')->>'industry') > ind.k
                ORDER BY lower((c.enrichment_data->'company')->>'industry') LIMIT 1) n
  ),
  ctry(k, v) AS (
    (SELECT lower(country), country FROM crm_contacts
      WHERE organization_id = p_organization_id AND country IS NOT NULL
      ORDER BY lower(country) LIMIT 1)
    UNION ALL
    SELECT n.k, n.v FROM ctry,
      LATERAL (SELECT lower(c.country) AS k, c.country AS v FROM crm_contacts c
                WHERE c.organization_id = p_organization_id AND c.country IS NOT NULL
                  AND lower(c.country) > ctry.k
                ORDER BY lower(c.country) LIMIT 1) n
  ),
  sen(k, v) AS (
    (SELECT lower(enrichment_data->>'seniority'), enrichment_data->>'seniority' FROM crm_contacts
      WHERE organization_id = p_organization_id AND enrichment_data->>'seniority' IS NOT NULL
      ORDER BY lower(enrichment_data->>'seniority') LIMIT 1)
    UNION ALL
    SELECT n.k, n.v FROM sen,
      LATERAL (SELECT lower(c.enrichment_data->>'seniority') AS k, c.enrichment_data->>'seniority' AS v FROM crm_contacts c
                WHERE c.organization_id = p_organization_id AND c.enrichment_data->>'seniority' IS NOT NULL
                  AND lower(c.enrichment_data->>'seniority') > sen.k
                ORDER BY lower(c.enrichment_data->>'seniority') LIMIT 1) n
  ),
  dept(k, v) AS (
    (SELECT lower(enrichment_data->>'department'), enrichment_data->>'department' FROM crm_contacts
      WHERE organization_id = p_organization_id AND enrichment_data->>'department' IS NOT NULL
      ORDER BY lower(enrichment_data->>'department') LIMIT 1)
    UNION ALL
    SELECT n.k, n.v FROM dept,
      LATERAL (SELECT lower(c.enrichment_data->>'department') AS k, c.enrichment_data->>'department' AS v FROM crm_contacts c
                WHERE c.organization_id = p_organization_id AND c.enrichment_data->>'department' IS NOT NULL
                  AND lower(c.enrichment_data->>'department') > dept.k
                ORDER BY lower(c.enrichment_data->>'department') LIMIT 1) n
  )
  SELECT jsonb_build_object(
    'industries',  coalesce((SELECT jsonb_agg(btrim(v) ORDER BY k) FROM ind  WHERE btrim(v) <> ''), '[]'::jsonb),
    'countries',   coalesce((SELECT jsonb_agg(btrim(v) ORDER BY k) FROM ctry WHERE btrim(v) <> ''), '[]'::jsonb),
    'seniorities', coalesce((SELECT jsonb_agg(btrim(v) ORDER BY k) FROM sen  WHERE btrim(v) <> ''), '[]'::jsonb),
    'departments', coalesce((SELECT jsonb_agg(btrim(v) ORDER BY k) FROM dept WHERE btrim(v) <> ''), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$$;

ALTER FUNCTION "public"."get_contact_filter_values"("p_organization_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_creative_paid_performance"("p_org" "uuid", "p_group_by" "text" DEFAULT 'angle'::"text", "p_since" "date" DEFAULT (CURRENT_DATE - 30), "p_min_impressions" integer DEFAULT 3000, "p_event" "text" DEFAULT 'auto'::"text") RETURNS TABLE("group_key" "text", "group_id" "uuid", "label" "text", "ads" integer, "impressions" bigint, "spend" numeric, "video_3s_views" bigint, "thruplays" bigint, "link_clicks" bigint, "conversions" numeric, "conversion_value" numeric, "hook_rate" numeric, "hold_rate" numeric, "ctr" numeric, "cpc" numeric, "cpa" numeric, "roas" numeric, "confident" boolean, "event" "text", "currency" "text", "brief_codes" "text"[])
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  WITH linked AS (
    SELECT DISTINCT ON (a.id) a.id AS ad_id, ca.brief_id
    FROM creative_assets ca
    JOIN ads a ON a.organization_id = ca.organization_id AND a.external_ad_id = ca.external_ad_id
    WHERE ca.organization_id = p_org AND ca.external_ad_id IS NOT NULL
    ORDER BY a.id, ca.created_at DESC
  ),
  daily AS (
    SELECT d.*, l.brief_id
    FROM ad_metrics_daily d JOIN linked l ON l.ad_id = d.ad_id
    WHERE d.organization_id = p_org AND d.date >= p_since
  ),
  ev AS (
    SELECT coalesce(
      nullif(p_event, 'auto'),
      (SELECT e FROM unnest(ARRAY['purchase', 'lead', 'complete_registration']) WITH ORDINALITY u(e, o)
        WHERE EXISTS (SELECT 1 FROM daily x WHERE coalesce((x.actions->>u.e)::numeric, 0) > 0)
        ORDER BY o LIMIT 1),
      'purchase') AS name
  ),
  ad_rows AS (
    SELECT d.ad_id, d.impressions, d.spend, d.video_3s_views, d.thruplays, d.link_clicks, d.currency,
      coalesce((d.actions->>ev.name)::numeric, 0) AS conv,
      coalesce((d.action_values->>ev.name)::numeric, 0) AS conv_value,
      cb.id AS brief_id, cb.code AS brief_code, cb.format, cb.platform AS brief_platform,
      ang.id AS angle_id, ang.code AS angle_code, ang.name AS angle_name, ang.kind AS angle_kind, ang.awareness,
      h.id AS hook_id, h.code AS hook_code, h.text AS hook_text, h.hook_type,
      i.id AS icp_id, i.name AS icp_name
    FROM daily d
    CROSS JOIN ev
    JOIN creative_briefs cb ON cb.id = d.brief_id AND cb.organization_id = p_org
    JOIN creative_angles ang ON ang.id = cb.angle_id
    LEFT JOIN creative_hooks h ON h.id = cb.hook_id
    LEFT JOIN library_icps i ON i.id = ang.icp_id
  ),
  keyed AS (
    SELECT r.*,
      CASE p_group_by
        WHEN 'angle' THEN r.angle_code WHEN 'hook' THEN coalesce(r.hook_code, 'no hook')
        WHEN 'hook_type' THEN coalesce(r.hook_type, 'none') WHEN 'angle_kind' THEN r.angle_kind
        WHEN 'awareness' THEN r.awareness WHEN 'format' THEN r.format
        WHEN 'platform' THEN r.brief_platform WHEN 'icp' THEN coalesce(r.icp_name, 'no ICP')
        WHEN 'brief' THEN r.brief_code ELSE r.angle_code END AS k,
      CASE p_group_by
        WHEN 'angle' THEN r.angle_id WHEN 'hook' THEN r.hook_id WHEN 'icp' THEN r.icp_id
        WHEN 'brief' THEN r.brief_id ELSE NULL END AS gid,
      CASE p_group_by
        WHEN 'angle' THEN r.angle_name WHEN 'hook' THEN r.hook_text WHEN 'brief' THEN r.angle_name
        ELSE NULL END AS lbl
    FROM ad_rows r
  )
  SELECT k, (array_agg(gid))[1], (array_agg(lbl))[1], count(DISTINCT ad_id)::int,
    sum(impressions)::bigint, round(sum(spend), 2),
    sum(video_3s_views)::bigint, sum(thruplays)::bigint, sum(link_clicks)::bigint,
    sum(conv), round(sum(conv_value), 2),
    round(sum(video_3s_views)::numeric / nullif(sum(impressions), 0) * 100, 2),
    round(sum(thruplays)::numeric / nullif(sum(video_3s_views), 0) * 100, 2),
    round(sum(link_clicks)::numeric / nullif(sum(impressions), 0) * 100, 2),
    round(sum(spend) / nullif(sum(link_clicks), 0), 2),
    round(sum(spend) / nullif(sum(conv), 0), 2),
    round(sum(conv_value) / nullif(sum(spend), 0), 2),
    sum(impressions) >= p_min_impressions,
    (SELECT name FROM ev),
    CASE WHEN count(DISTINCT currency) > 1 THEN 'mixed' ELSE max(currency) END,
    array_agg(DISTINCT brief_code)
  FROM keyed GROUP BY k
  ORDER BY sum(spend) DESC NULLS LAST;
$$;

ALTER FUNCTION "public"."get_creative_paid_performance"("p_org" "uuid", "p_group_by" "text", "p_since" "date", "p_min_impressions" integer, "p_event" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_creative_performance"("p_org" "uuid", "p_group_by" "text" DEFAULT 'angle'::"text", "p_since" timestamp with time zone DEFAULT ("now"() - '90 days'::interval), "p_min_posts" integer DEFAULT 3, "p_min_impressions" integer DEFAULT 1000) RETURNS TABLE("group_key" "text", "group_id" "uuid", "label" "text", "posts" integer, "impressions" bigint, "engagements" bigint, "avg_engagement_rate" numeric, "avg_lift" numeric, "best_lift" numeric, "confident" boolean, "brief_codes" "text"[])
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  WITH m AS (
    SELECT spm.*, coalesce(spm.engagement_rate,
             (coalesce(spm.likes,0) + coalesce(spm.comments,0) + coalesce(spm.shares,0) + coalesce(spm.saves,0))::numeric
               / nullif(greatest(coalesce(spm.impressions,0), coalesce(spm.views,0)), 0) * 100) AS er
    FROM social_post_metrics spm
    WHERE spm.organization_id = p_org AND spm.published_at >= now() - interval '180 days'
  ),
  baseline AS (
    SELECT account_id, platform, percentile_cont(0.5) WITHIN GROUP (ORDER BY er)::numeric AS med
    FROM m WHERE published_at >= now() - interval '90 days' AND er IS NOT NULL
    GROUP BY account_id, platform
  ),
  post_brief AS (
    SELECT ca.publish_queue_id AS queue_id, ca.brief_id
    FROM creative_assets ca WHERE ca.organization_id = p_org AND ca.publish_queue_id IS NOT NULL
    UNION
    SELECT pq.id, ci.creative_brief_id
    FROM publish_queue pq
    LEFT JOIN content_outputs co ON co.id = pq.output_id
    JOIN content_ideas ci ON ci.id = coalesce(nullif(pq.publish_content->'slot'->>'idea_id', '')::uuid, co.idea_id)
    WHERE pq.organization_id = p_org AND ci.creative_brief_id IS NOT NULL
  ),
  post_rows AS (
    SELECT DISTINCT ON (m.queue_id) m.queue_id, m.impressions, m.views, m.er,
      coalesce(m.likes,0) + coalesce(m.comments,0) + coalesce(m.shares,0) + coalesce(m.saves,0) AS eng,
      m.er / nullif(b.med, 0) AS lift,
      cb.id AS brief_id, cb.code AS brief_code, cb.format, cb.platform AS brief_platform,
      ang.id AS angle_id, ang.code AS angle_code, ang.name AS angle_name, ang.kind AS angle_kind, ang.awareness,
      h.id AS hook_id, h.code AS hook_code, h.text AS hook_text, h.hook_type,
      i.id AS icp_id, i.name AS icp_name
    FROM post_brief pb
    JOIN m ON m.queue_id = pb.queue_id
    JOIN creative_briefs cb ON cb.id = pb.brief_id AND cb.organization_id = p_org
    JOIN creative_angles ang ON ang.id = cb.angle_id
    LEFT JOIN creative_hooks h ON h.id = cb.hook_id
    LEFT JOIN library_icps i ON i.id = ang.icp_id
    LEFT JOIN baseline b ON b.account_id = m.account_id AND b.platform = m.platform
    WHERE m.published_at >= p_since
  ),
  keyed AS (
    SELECT r.*,
      CASE p_group_by
        WHEN 'angle' THEN r.angle_code WHEN 'hook' THEN coalesce(r.hook_code, 'no hook')
        WHEN 'hook_type' THEN coalesce(r.hook_type, 'none') WHEN 'angle_kind' THEN r.angle_kind
        WHEN 'awareness' THEN r.awareness WHEN 'format' THEN r.format
        WHEN 'platform' THEN r.brief_platform WHEN 'icp' THEN coalesce(r.icp_name, 'no ICP')
        WHEN 'brief' THEN r.brief_code ELSE r.angle_code END AS k,
      CASE p_group_by
        WHEN 'angle' THEN r.angle_id WHEN 'hook' THEN r.hook_id WHEN 'icp' THEN r.icp_id
        WHEN 'brief' THEN r.brief_id ELSE NULL END AS gid,
      CASE p_group_by
        WHEN 'angle' THEN r.angle_name WHEN 'hook' THEN r.hook_text WHEN 'brief' THEN r.angle_name
        ELSE NULL END AS lbl
    FROM post_rows r
  )
  SELECT k, (array_agg(gid))[1], (array_agg(lbl))[1], count(*)::int,
    sum(greatest(coalesce(impressions,0), coalesce(views,0)))::bigint, sum(eng)::bigint,
    round(avg(er), 3), round(avg(lift), 2), round(max(lift), 2),
    count(*) >= p_min_posts AND sum(greatest(coalesce(impressions,0), coalesce(views,0))) >= p_min_impressions,
    array_agg(DISTINCT brief_code)
  FROM keyed GROUP BY k
  ORDER BY avg(lift) DESC NULLS LAST, count(*) DESC;
$$;

ALTER FUNCTION "public"."get_creative_performance"("p_org" "uuid", "p_group_by" "text", "p_since" timestamp with time zone, "p_min_posts" integer, "p_min_impressions" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_custom_signal_leads"("p_org_id" "uuid", "p_limit" integer DEFAULT 50, "p_offset" integer DEFAULT 0, "p_search" "text" DEFAULT NULL::"text", "p_signal_types" "text"[] DEFAULT NULL::"text"[], "p_has_email" boolean DEFAULT NULL::boolean, "p_max_age_days" integer DEFAULT NULL::integer, "p_sort_by" "text" DEFAULT 'signal_date'::"text", "p_sort_dir" "text" DEFAULT 'desc'::"text", "p_employee_bands" "text"[] DEFAULT NULL::"text"[], "p_revenue_bands" "text"[] DEFAULT NULL::"text"[], "p_industries" "text"[] DEFAULT NULL::"text"[]) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $_$
DECLARE
  v_result jsonb;
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
  v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
  v_cutoff date := NULL;
  v_sort text := lower(COALESCE(p_sort_by, 'signal_date'));
  v_dir text := CASE WHEN lower(COALESCE(p_sort_dir, 'desc')) = 'asc' THEN 'asc' ELSE 'desc' END;
  v_emp text[] := NULL;
  v_rev text[] := NULL;
  v_ind text[] := NULL;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.organization_members m
    WHERE m.organization_id = p_org_id AND m.user_id = auth.uid()
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden', 'leads', '[]'::jsonb, 'total', 0);
  END IF;

  IF v_sort NOT IN ('signal_date', 'name', 'company', 'email',
                    'employees', 'revenue', 'industry', 'country') THEN
    v_sort := 'signal_date';
  END IF;

  IF p_max_age_days IS NOT NULL AND p_max_age_days > 0 THEN
    v_cutoff := (now() AT TIME ZONE 'utc')::date - LEAST(p_max_age_days, 3650);
  END IF;

  SELECT NULLIF(ARRAY(SELECT btrim(v) FROM unnest(COALESCE(p_employee_bands, '{}')) v WHERE btrim(v) <> ''), '{}')
    INTO v_emp;
  SELECT NULLIF(ARRAY(SELECT public.signal_revenue_band(v) FROM unnest(COALESCE(p_revenue_bands, '{}')) v
                      WHERE public.signal_revenue_band(v) IS NOT NULL), '{}')
    INTO v_rev;
  SELECT NULLIF(ARRAY(SELECT lower(btrim(v)) FROM unnest(COALESCE(p_industries, '{}')) v WHERE btrim(v) <> ''), '{}')
    INTO v_ind;

  WITH org_companies AS (
    -- One row per normalized domain for this org. A domain can have several
    -- discovered-company rows (209 of them in prod), and doing this as a
    -- correlated lateral cost 75s per call — the normalize function defeats any
    -- index, so scan the org's companies once and join on the result.
    SELECT DISTINCT ON (nd) nd, employee_count_estimate, employee_signal, revenue_range
    FROM (
      SELECT public.signal_normalize_domain(d.domain) AS nd,
             d.employee_count_estimate, d.employee_signal, d.revenue_range, d.scraped_at, d.id
      FROM public.lb_discovered_companies d
      WHERE d.organization_id = p_org_id AND d.domain IS NOT NULL
    ) x
    WHERE nd IS NOT NULL
    ORDER BY nd,
             (employee_count_estimate IS NOT NULL) DESC,
             (revenue_range IS NOT NULL) DESC,
             scraped_at DESC NULLS LAST,
             id
  ), base AS (
    SELECT c.id, c.display_name, c.job_title, c.company, c.primary_email, c.email_type,
      c.primary_linkedin_url,
      COALESCE(NULLIF(c.company_website, ''),
               c.discovery_metadata->>'ai_signal_company_website') AS website_url,
      COALESCE(c.discovery_metadata->>'signal_type', ps.pack_key) AS signal_type,
      COALESCE(ps.name, ps.pack_key) AS signal_name,
      c.discovery_metadata->>'signal_date' AS signal_date,
      c.discovery_metadata->>'directory_evidence_url' AS source_url,
      NULLIF(c.discovery_metadata->>'signal_detail', '') AS signal_summary,
      NULLIF(c.discovery_metadata->>'signal_why_it_matters', '') AS why_it_matters,
      COALESCE(
        NULLIF(c.discovery_metadata->>'company_employee_count', '')::integer,
        dc.employee_count_estimate
      ) AS employee_count,
      COALESCE(
        NULLIF(c.discovery_metadata->>'company_employee_range', ''),
        NULLIF(c.discovery_metadata->>'ai_signal_company_size', ''),
        dc.employee_signal
      ) AS employee_range,
      COALESCE(
        NULLIF(c.discovery_metadata->>'company_revenue_range', ''),
        NULLIF(c.discovery_metadata->>'ai_signal_revenue', ''),
        dc.revenue_range
      ) AS revenue_range,
      COALESCE(
        NULLIF(c.discovery_metadata->>'company_industry', ''),
        NULLIF(c.discovery_metadata->>'ai_signal_company_industry', ''),
        NULLIF(c.enrichment_data->>'industry', ''),
        cc.industry
      ) AS industry,
      CASE WHEN jsonb_typeof(c.discovery_metadata->'company_linkedin_industries') = 'array'
        THEN c.discovery_metadata->'company_linkedin_industries' END AS linkedin_industries,
      CASE WHEN jsonb_typeof(c.discovery_metadata->'company_naics_titles') = 'array'
        THEN c.discovery_metadata->'company_naics_titles' END AS naics_titles,
      COALESCE(NULLIF(c.discovery_metadata->>'company_country', ''), c.country, cc.country) AS company_country,
      CASE
        WHEN c.discovery_metadata->>'signal_date' ~ '^\d{4}-\d{2}-\d{2}$'
        THEN (c.discovery_metadata->>'signal_date')::date
      END AS signal_date_parsed
    FROM public.crm_contacts c
    JOIN public.pack_subscriptions ps ON ps.id::text = c.discovery_metadata->>'signal_subscription_id'
    LEFT JOIN public.crm_companies cc
      ON cc.id = c.company_id AND cc.organization_id = p_org_id
    LEFT JOIN org_companies dc
      ON dc.nd = public.signal_normalize_domain(
           COALESCE(NULLIF(c.company_website, ''),
                    c.enrichment_data->>'website',
                    c.discovery_metadata->>'ai_signal_company_website')
         )
    WHERE c.organization_id = p_org_id AND ps.organization_id = p_org_id
      AND (p_search IS NULL OR btrim(p_search) = ''
           OR c.display_name ILIKE '%'||btrim(p_search)||'%'
           OR c.company ILIKE '%'||btrim(p_search)||'%'
           OR c.primary_email ILIKE '%'||btrim(p_search)||'%')
      AND (p_signal_types IS NULL OR cardinality(p_signal_types) = 0
           OR COALESCE(c.discovery_metadata->>'signal_type', ps.pack_key) = ANY(p_signal_types))
      AND (p_has_email IS NULL
           OR (p_has_email AND NULLIF(c.primary_email,'') IS NOT NULL)
           OR (NOT p_has_email AND NULLIF(c.primary_email,'') IS NULL))
  ), filtered AS (
    SELECT * FROM base
    WHERE (v_cutoff IS NULL OR signal_date_parsed >= v_cutoff)
      AND (v_emp IS NULL
           OR public.signal_employee_band(employee_count, employee_range) = ANY(v_emp))
      AND (v_rev IS NULL
           OR public.signal_revenue_band(revenue_range) = ANY(v_rev))
      AND (v_ind IS NULL
           OR lower(COALESCE(industry, '')) = ANY(v_ind))
  ), counted AS (
    SELECT count(*) AS total FROM filtered
  ), paged AS (
    SELECT * FROM filtered
    ORDER BY
      CASE WHEN v_dir = 'asc' THEN
        CASE v_sort
          WHEN 'name'     THEN lower(display_name)
          WHEN 'company'  THEN lower(NULLIF(company, ''))
          WHEN 'email'    THEN lower(NULLIF(primary_email, ''))
          WHEN 'industry' THEN lower(NULLIF(industry, ''))
          WHEN 'country'  THEN lower(NULLIF(company_country, ''))
        END
      END ASC NULLS LAST,
      CASE WHEN v_dir = 'desc' THEN
        CASE v_sort
          WHEN 'name'     THEN lower(display_name)
          WHEN 'company'  THEN lower(NULLIF(company, ''))
          WHEN 'email'    THEN lower(NULLIF(primary_email, ''))
          WHEN 'industry' THEN lower(NULLIF(industry, ''))
          WHEN 'country'  THEN lower(NULLIF(company_country, ''))
        END
      END DESC NULLS LAST,
      CASE WHEN v_sort = 'signal_date' AND v_dir = 'asc'  THEN signal_date_parsed END ASC NULLS LAST,
      CASE WHEN v_sort = 'signal_date' AND v_dir = 'desc' THEN signal_date_parsed END DESC NULLS LAST,
      CASE WHEN v_sort = 'employees' AND v_dir = 'asc'  THEN employee_count END ASC NULLS LAST,
      CASE WHEN v_sort = 'employees' AND v_dir = 'desc' THEN employee_count END DESC NULLS LAST,
      CASE WHEN v_sort = 'revenue' AND v_dir = 'asc'
           THEN public.signal_revenue_rank(revenue_range) END ASC NULLS LAST,
      CASE WHEN v_sort = 'revenue' AND v_dir = 'desc'
           THEN public.signal_revenue_rank(revenue_range) END DESC NULLS LAST,
      id DESC
    LIMIT v_limit OFFSET v_offset
  )
  SELECT jsonb_build_object(
    'ok', true,
    'total', (SELECT total FROM counted),
    'leads', COALESCE(jsonb_agg(jsonb_build_object(
      'id', id,
      'name', display_name,
      'title', job_title,
      'company', company,
      'website_url', website_url,
      'email', primary_email,
      'email_status', COALESCE(email_type, CASE WHEN NULLIF(primary_email,'') IS NOT NULL THEN 'available' END),
      'linkedin_url', primary_linkedin_url,
      'signal_type', signal_type,
      'signal_name', signal_name,
      'signal_date', signal_date,
      'source_url', source_url,
      'signal_summary', signal_summary,
      'why_it_matters', why_it_matters,
      'company_employee_count', employee_count,
      'company_employee_range', employee_range,
      'company_employee_band', public.signal_employee_band(employee_count, employee_range),
      'company_revenue_range', revenue_range,
      'company_industry', industry,
      'company_linkedin_industries', linkedin_industries,
      'company_naics_titles', naics_titles,
      'company_country', company_country
    )), '[]'::jsonb)
  ) INTO v_result FROM paged;

  RETURN v_result;
END;
$_$;

CREATE OR REPLACE FUNCTION "public"."get_direct_linkedin_pilot"("p_organization_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT jsonb_build_object(
    'organization_id', p_organization_id,
    'client_id', candidate.config->'client_id',
    'client_secret', candidate.config->'client_secret',
    'return_origin', candidate.config->'return_origin'
  )
  FROM (
    SELECT decrypted_secret::jsonb AS config
    FROM vault.decrypted_secrets
    WHERE name = 'aca_direct_linkedin_pilot'
  ) AS candidate
  WHERE candidate.config->>'organization_id' = p_organization_id::text
    OR candidate.config->'all_workspaces' = 'true'::jsonb;
$$;

ALTER FUNCTION "public"."get_direct_linkedin_pilot"("p_organization_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_direct_meta_publishing_config"("p_organization_id" "uuid", "p_provider" "text") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT jsonb_build_object(
    'organization_id', p_organization_id,
    'client_id', candidate.config->'client_id',
    'client_secret', candidate.config->'client_secret',
    'config_id', candidate.config->'config_id',
    'return_origin', candidate.config->'return_origin'
  )
  FROM (
    SELECT decrypted_secret::jsonb AS config
    FROM vault.decrypted_secrets
    WHERE name = CASE p_provider
      WHEN 'facebook' THEN 'aca_direct_facebook_publishing'
      WHEN 'instagram' THEN 'aca_direct_instagram_publishing'
    END
  ) AS candidate
  WHERE candidate.config->>'organization_id' = p_organization_id::text
    OR candidate.config->>'review_organization_id' = p_organization_id::text
    OR candidate.config->'all_workspaces' = 'true'::jsonb;
$$;

ALTER FUNCTION "public"."get_direct_meta_publishing_config"("p_organization_id" "uuid", "p_provider" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_direct_youtube_pilot"("p_organization_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT candidate.config - 'organization_id'
  FROM (
    SELECT decrypted_secret::jsonb AS config
    FROM vault.decrypted_secrets
    WHERE name = 'aca_direct_youtube_pilot'
  ) AS candidate
  WHERE candidate.config->>'organization_id' = p_organization_id::text;
$$;

ALTER FUNCTION "public"."get_direct_youtube_pilot"("p_organization_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_domain_delivery_monitoring"("p_domain_id" "uuid", "p_days" integer DEFAULT 7) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_domain public.email_sending_domains%ROWTYPE;
  v_days integer := coalesce(p_days, 7);
  v_since timestamptz;
  v_providers jsonb;
  v_probes jsonb;
  v_postmaster jsonb;
BEGIN
  IF v_days < 1 OR v_days > 90 THEN RAISE EXCEPTION 'Days must be between 1 and 90' USING ERRCODE = '22023'; END IF;
  SELECT * INTO v_domain FROM public.email_sending_domains WHERE id = p_domain_id;
  IF NOT FOUND OR (auth.role() IS DISTINCT FROM 'service_role' AND NOT public.is_super_admin(auth.uid()) AND NOT EXISTS (
    SELECT 1 FROM public.organization_members WHERE organization_id = v_domain.organization_id AND user_id = auth.uid())) THEN
    RAISE EXCEPTION 'Domain unavailable or permission denied' USING ERRCODE = '42501';
  END IF;
  v_since := now() - make_interval(days => v_days);

  -- Restrict the hot log by tenant, indexed date and the domain's mailbox IDs.
  -- A sent handoff is not confirmed delivery. Failed SMTP attempts (which can
  -- have NULL sent_at) belong in the attempted denominator, skipped rows do not.
  WITH attempts AS (
    SELECT l.*, lower(split_part(l.recipient_email, '@', 2)) AS recipient_domain
    FROM public.email_send_log l
    WHERE l.organization_id = v_domain.organization_id AND l.created_at >= v_since
      AND l.mailbox_id IN (SELECT id FROM public.email_mailboxes
        WHERE sending_domain_id = p_domain_id AND organization_id = v_domain.organization_id)
      AND l.status IN ('sent', 'delivered', 'opened', 'clicked', 'replied', 'bounced', 'blocked', 'failed', 'spam')
  ), classified AS (
    SELECT CASE
      WHEN recipient_domain IN ('gmail.com', 'googlemail.com') THEN 'gmail'
      WHEN recipient_domain IN ('outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'hotmail.co.uk', 'hotmail.fr', 'outlook.fr') THEN 'microsoft'
      WHEN recipient_domain IN ('yahoo.com', 'ymail.com', 'rocketmail.com', 'yahoo.co.uk', 'yahoo.fr', 'yahoo.ca', 'yahoo.com.au') THEN 'yahoo'
      WHEN recipient_domain IN ('aol.com', 'icloud.com', 'me.com', 'mac.com', 'proton.me', 'protonmail.com', 'gmx.com', 'gmx.de', 'mail.com', 'zoho.com') THEN 'other_consumer'
      WHEN cache.mx_provider = 'google' THEN 'gmail'
      WHEN cache.mx_provider = 'microsoft' THEN 'microsoft'
      ELSE 'unknown' END AS provider,
      CASE
        WHEN opened_at IS NOT NULL OR clicked_at IS NOT NULL OR replied_at IS NOT NULL
          OR status IN ('delivered', 'opened', 'clicked', 'replied') OR lower(coalesce(trace_status, '')) = 'delivered' THEN 'delivered'
        WHEN error_category = 'reputation_block' THEN 'reputation_rejected'
        WHEN error_category IN ('hard_bounce', 'ndr_bounce') OR (status = 'bounced' AND bounced_at IS NOT NULL) THEN 'recipient_bounced'
        WHEN status IN ('failed', 'blocked', 'spam', 'bounced') OR lower(coalesce(trace_status, '')) IN ('failed', 'quarantined', 'filteredasspam') THEN 'send_failed'
        ELSE 'unconfirmed' END AS outcome
    FROM attempts
    -- DNS MX evidence is shared globally. Look up only attempted recipient
    -- domains; LIMIT 1 ensures duplicate cache entries cannot multiply sends.
    LEFT JOIN LATERAL (
      SELECT mx_provider FROM public.domain_pattern_cache
      WHERE domain = attempts.recipient_domain AND mx_valid = true
        AND last_verified_at IS NOT NULL AND expires_at > now()
      ORDER BY last_verified_at DESC LIMIT 1
    ) cache ON true
  ), cohorts AS (
    SELECT provider, count(*) AS attempted,
      count(*) FILTER (WHERE outcome = 'delivered') AS delivered,
      count(*) FILTER (WHERE outcome = 'reputation_rejected') AS reputation_rejected,
      count(*) FILTER (WHERE outcome = 'recipient_bounced') AS recipient_bounced,
      count(*) FILTER (WHERE outcome = 'send_failed') AS send_failed,
      count(*) FILTER (WHERE outcome = 'unconfirmed') AS unconfirmed
    FROM classified GROUP BY provider
  ) SELECT coalesce(jsonb_agg(to_jsonb(cohorts) ORDER BY provider), '[]'::jsonb) INTO v_providers FROM cohorts;

  WITH cohorts AS (
    SELECT coalesce(nullif(btrim(seed_provider), ''), 'unknown') AS seed_provider,
      count(*) AS attempted,
      count(*) FILTER (WHERE outcome = 'delivered' AND transport = 'graph' AND lower(btrim(trace_status)) = 'delivered') AS delivered,
      count(*) FILTER (WHERE outcome = 'smtp_accepted' OR (outcome = 'delivered' AND transport = 'smtp' AND trace_status = 'SmtpAccepted')) AS smtp_accepted,
      count(*) FILTER (WHERE outcome = 'failed_550') AS reputation_rejected,
      count(*) FILTER (WHERE outcome = 'spam') AS spam,
      count(*) FILTER (WHERE outcome = 'send_failed') AS send_failed,
      count(*) FILTER (WHERE outcome IN ('pending', 'no_trace') OR (outcome = 'delivered'
        AND NOT coalesce((transport = 'graph' AND lower(btrim(trace_status)) = 'delivered')
          OR (transport = 'smtp' AND trace_status = 'SmtpAccepted'), false))) AS unconfirmed
    FROM public.email_domain_probes
    WHERE domain_id = p_domain_id AND organization_id = v_domain.organization_id AND created_at >= v_since
      AND (sent_at IS NOT NULL OR outcome <> 'pending')
    GROUP BY 1
  ) SELECT coalesce(jsonb_agg(to_jsonb(cohorts) ORDER BY seed_provider), '[]'::jsonb) INTO v_probes FROM cohorts;

  SELECT jsonb_build_object('recorded_for', recorded_for,
    'domain_reputation', domain_reputation, 'ip_reputation', ip_reputation,
    'spam_rate', spam_rate, 'dkim_success_ratio', dkim_success_ratio,
    'spf_success_ratio', spf_success_ratio, 'dmarc_success_ratio', dmarc_success_ratio,
    'delivery_errors', delivery_errors)
  INTO v_postmaster FROM public.email_domain_reputation_log
  WHERE domain_id = p_domain_id AND organization_id = v_domain.organization_id
  ORDER BY recorded_for DESC LIMIT 1;

  RETURN jsonb_build_object('domain_id', p_domain_id, 'days', v_days,
    'window_start', v_since, 'window_end', now(),
    'sending_paused_at', v_domain.sending_paused_at, 'sending_pause_reason', v_domain.sending_pause_reason,
    'sending_paused_by', v_domain.sending_paused_by,
    'technically_unusable', public.is_sending_domain_technically_unusable(p_domain_id),
    'probe_status', jsonb_build_object(
      'last_skip_at', v_domain.last_probe_skip_at,
      'last_skip_reason', v_domain.last_probe_skip_reason,
      'has_candidate_sender', EXISTS (
        SELECT 1 FROM public.email_mailboxes
        WHERE organization_id = v_domain.organization_id AND sending_domain_id = p_domain_id
          AND status IN ('ready', 'paused')
      ),
      'has_seed', EXISTS (
        SELECT 1 FROM public.email_domain_probe_seeds
        WHERE active AND (organization_id = v_domain.organization_id OR organization_id IS NULL)
      )
    ),
    'recipient_providers', v_providers, 'probes', v_probes, 'gmail_postmaster', v_postmaster);
END;
$$;

CREATE OR REPLACE FUNCTION "public"."get_lead_list_processing_provider_status"("p_list_id" "uuid") RETURNS TABLE("provider" "text", "chain_position" integer, "key_configured" boolean, "key_valid" boolean, "provider_plan" "text", "attempt_count" bigint, "running_count" bigint, "found_count" bigint, "not_found_count" bigint, "skipped_count" bigint, "failed_count" bigint, "last_attempt_at" timestamp with time zone, "last_success_at" timestamp with time zone, "last_error" "text", "daily_request_count" integer, "daily_cap" integer, "daily_found_count" bigint)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  WITH selected_policy AS (
    SELECT policy.* FROM public.lead_list_processing_policies policy
    WHERE policy.lead_list_id = p_list_id
      AND EXISTS (SELECT 1 FROM public.organization_members membership
        WHERE membership.organization_id = policy.organization_id AND membership.user_id = auth.uid())
    LIMIT 1
  ),
  configured_providers AS (
    SELECT selected_policy.organization_id, configured.provider, configured.ordinality::INTEGER AS chain_position
    FROM selected_policy
    CROSS JOIN LATERAL unnest(
      CASE WHEN cardinality(COALESCE(selected_policy.email_provider_chain, ARRAY[]::TEXT[])) > 0 THEN selected_policy.email_provider_chain
           WHEN selected_policy.email_provider IS NOT NULL THEN ARRAY[selected_policy.email_provider]
           ELSE ARRAY[]::TEXT[] END
    ) WITH ORDINALITY AS configured(provider, ordinality)
  ),
  latest_keys AS (
    SELECT DISTINCT ON (api_key.organization_id, api_key.provider)
      api_key.organization_id, api_key.provider, TRUE AS key_configured,
      api_key.is_valid AS key_valid, api_key.metadata ->> 'plan' AS provider_plan
    FROM public.api_keys api_key
    JOIN selected_policy ON selected_policy.organization_id = api_key.organization_id
    WHERE api_key.provider IN ('apollo', 'hunter', 'prospeo', 'moltsets', 'quickenrich', 'blitzapi', 'getleads')
    ORDER BY api_key.organization_id, api_key.provider, api_key.updated_at DESC NULLS LAST, api_key.created_at DESC
  ),
  lookup_totals AS (
    SELECT outcome.provider,
      COUNT(*) FILTER (WHERE outcome.outcome = 'found') AS found_count,
      COUNT(*) FILTER (WHERE outcome.outcome = 'not_found') AS not_found_count
    FROM public.email_provider_lookup_outcomes outcome
    JOIN selected_policy ON selected_policy.lead_list_id = outcome.lead_list_id
    GROUP BY outcome.provider
  ),
  attempt_totals AS (
    SELECT attempt.provider, COUNT(*) AS attempt_count,
      COUNT(*) FILTER (WHERE attempt.status = 'running' AND attempt.started_at > NOW() - INTERVAL '15 minutes') AS running_count,
      COUNT(*) FILTER (WHERE attempt.status = 'skipped') AS skipped_count,
      COUNT(*) FILTER (WHERE attempt.status = 'failed' OR (attempt.status = 'running' AND attempt.started_at <= NOW() - INTERVAL '15 minutes')) AS failed_count,
      MAX(attempt.started_at) AS last_attempt_at,
      MAX(attempt.completed_at) FILTER (WHERE attempt.status = 'found') AS last_success_at,
      (ARRAY_AGG(COALESCE(attempt.error_message, attempt.error_code) ORDER BY attempt.started_at DESC)
        FILTER (WHERE attempt.status = 'failed' AND COALESCE(attempt.error_message, attempt.error_code) IS NOT NULL))[1] AS last_error
    FROM public.lead_list_processing_provider_attempts attempt
    JOIN selected_policy ON selected_policy.lead_list_id = attempt.lead_list_id
    GROUP BY attempt.provider
  ),
  daily_usage AS (
    SELECT usage.provider, usage.request_count, usage.daily_cap
    FROM public.enrichment_provider_daily_usage usage
    JOIN selected_policy ON selected_policy.organization_id = usage.organization_id
    WHERE usage.usage_date = CURRENT_DATE
  ),
  daily_success AS (
    SELECT history.provider, COUNT(*) FILTER (WHERE NULLIF(history.data_found ->> 'email', '') IS NOT NULL) AS found_count
    FROM public.enrichment_history history
    JOIN selected_policy ON selected_policy.organization_id = history.organization_id
    WHERE history.created_at >= CURRENT_DATE
    GROUP BY history.provider
  )
  SELECT configured.provider, configured.chain_position,
    COALESCE(latest_key.key_configured, FALSE), COALESCE(latest_key.key_valid, FALSE), latest_key.provider_plan,
    COALESCE(attempt.attempt_count, 0), COALESCE(attempt.running_count, 0),
    COALESCE(lookup.found_count, 0), COALESCE(lookup.not_found_count, 0),
    COALESCE(attempt.skipped_count, 0), COALESCE(attempt.failed_count, 0),
    attempt.last_attempt_at, attempt.last_success_at, attempt.last_error,
    usage.request_count, usage.daily_cap, COALESCE(success.found_count, 0)
  FROM configured_providers configured
  LEFT JOIN latest_keys latest_key ON latest_key.organization_id = configured.organization_id AND latest_key.provider = configured.provider
  LEFT JOIN lookup_totals lookup ON lookup.provider = configured.provider
  LEFT JOIN attempt_totals attempt ON attempt.provider = configured.provider
  LEFT JOIN daily_usage usage ON usage.provider = configured.provider
  LEFT JOIN daily_success success ON success.provider = configured.provider
  ORDER BY configured.chain_position;
$$;

CREATE OR REPLACE FUNCTION "public"."get_managed_meta_ads_app_secret"("p_app_id" "text") RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select decrypted_secret::jsonb->>'client_secret'
  from vault.decrypted_secrets
  where name = 'aca_direct_facebook_publishing'
    and decrypted_secret::jsonb->>'client_id' = p_app_id
  limit 1
$$;

ALTER FUNCTION "public"."get_managed_meta_ads_app_secret"("p_app_id" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_managed_meta_ads_config"("p_organization_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select jsonb_build_object(
    'app_id', config->>'app_id',
    'config_id', config->>'config_id',
    'app_secret', public.get_managed_meta_ads_app_secret(config->>'app_id')
  )
  from (
    select decrypted_secret::jsonb as config
    from vault.decrypted_secrets
    where name = 'aca_managed_meta_ads'
    limit 1
  ) as settings
  where config->>'pilot_organization_id' = p_organization_id::text
    or config->'all_workspaces' = 'true'::jsonb
$$;

ALTER FUNCTION "public"."get_managed_meta_ads_config"("p_organization_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_managed_meta_operation_config"("p_organization_id" "uuid", "p_capability" "text") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select jsonb_build_object(
    'app_id', config->>'app_id',
    'config_id', config->'config_ids'->>p_capability,
    'app_secret', public.get_managed_meta_ads_app_secret(config->>'app_id')
  )
  from (
    select decrypted_secret::jsonb as config
    from vault.decrypted_secrets
    where name = 'aca_managed_meta_operations'
    limit 1
  ) as settings
  where p_capability in ('campaigns', 'leads', 'comments')
    and (config->>'pilot_organization_id' = p_organization_id::text
      or config->'all_workspaces' = 'true'::jsonb)
$$;

ALTER FUNCTION "public"."get_managed_meta_operation_config"("p_organization_id" "uuid", "p_capability" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_meta_discover_brands"("p_org" "uuid") RETURNS TABLE("page_id" "text", "page_name" "text")
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT ad.page_id, max(ad.page_name)
  FROM competitor_ads ad
  WHERE ad.organization_id = p_org AND ad.meta_archive_seen_at IS NOT NULL AND ad.page_id IS NOT NULL
  GROUP BY ad.page_id ORDER BY max(ad.page_name) NULLS LAST, ad.page_id;
$$;

ALTER FUNCTION "public"."get_meta_discover_brands"("p_org" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_or_create_conversation"("p_org_id" "uuid", "p_contact_id" "uuid", "p_channel" "text", "p_channel_account_id" "uuid" DEFAULT NULL::"uuid", "p_external_conversation_id" "text" DEFAULT NULL::"text", "p_external_participant_id" "text" DEFAULT NULL::"text", "p_mailbox_id" "uuid" DEFAULT NULL::"uuid", "p_provider" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_conversation_id UUID;
  v_provider TEXT := COALESCE(p_provider, 'unipile');
BEGIN
  IF p_channel = 'email' THEN
    SELECT id INTO v_conversation_id
    FROM crm_conversations
    WHERE organization_id = p_org_id
      AND contact_id = p_contact_id
      AND channel = p_channel
      AND mailbox_id IS NOT DISTINCT FROM p_mailbox_id
      AND (p_mailbox_id IS NOT NULL OR provider = v_provider);
  ELSE
    SELECT id INTO v_conversation_id
    FROM crm_conversations
    WHERE organization_id = p_org_id
      AND contact_id = p_contact_id
      AND channel = p_channel;
  END IF;

  IF v_conversation_id IS NULL THEN
    INSERT INTO crm_conversations (
      organization_id, contact_id, channel, channel_account_id,
      external_conversation_id, external_participant_id, mailbox_id, provider
    ) VALUES (
      p_org_id, p_contact_id, p_channel, p_channel_account_id,
      p_external_conversation_id, p_external_participant_id, p_mailbox_id, v_provider
    )
    RETURNING id INTO v_conversation_id;
  ELSE
    UPDATE crm_conversations
    SET
      channel_account_id = COALESCE(p_channel_account_id, channel_account_id),
      external_conversation_id = COALESCE(p_external_conversation_id, external_conversation_id),
      external_participant_id = COALESCE(p_external_participant_id, external_participant_id),
      mailbox_id = COALESCE(p_mailbox_id, mailbox_id),
      updated_at = NOW()
    WHERE id = v_conversation_id
      AND (
        (p_channel_account_id IS NOT NULL AND channel_account_id IS DISTINCT FROM p_channel_account_id)
        OR (p_external_conversation_id IS NOT NULL AND external_conversation_id IS DISTINCT FROM p_external_conversation_id)
        OR (p_external_participant_id IS NOT NULL AND external_participant_id IS DISTINCT FROM p_external_participant_id)
        OR (p_mailbox_id IS NOT NULL AND mailbox_id IS DISTINCT FROM p_mailbox_id)
      );
  END IF;

  RETURN v_conversation_id;
END;
$$;

ALTER FUNCTION "public"."get_or_create_conversation"("p_org_id" "uuid", "p_contact_id" "uuid", "p_channel" "text", "p_channel_account_id" "uuid", "p_external_conversation_id" "text", "p_external_participant_id" "text", "p_mailbox_id" "uuid", "p_provider" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_public_signal_library_people_page"("p_limit" integer DEFAULT 50, "p_offset" integer DEFAULT 0, "p_search" "text" DEFAULT NULL::"text", "p_type" "text" DEFAULT NULL::"text", "p_window" "text" DEFAULT 'all'::"text", "p_has_email" boolean DEFAULT NULL::boolean, "p_sort_by" "text" DEFAULT 'date'::"text", "p_sort_dir" "text" DEFAULT 'desc'::"text", "p_employee_bands" "text"[] DEFAULT NULL::"text"[], "p_revenue_bands" "text"[] DEFAULT NULL::"text"[], "p_industries" "text"[] DEFAULT NULL::"text"[]) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_result jsonb;
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
  v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
  v_search text := NULL;
  v_type text := NULLIF(lower(COALESCE(p_type, '')), '');
  v_cutoff date := NULL;
  v_sort text := lower(COALESCE(p_sort_by, 'date'));
  v_dir text := CASE WHEN lower(COALESCE(p_sort_dir, 'desc')) = 'asc' THEN 'asc' ELSE 'desc' END;
  v_emp text[] := NULL;
  v_rev text[] := NULL;
  v_ind text[] := NULL;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'authentication_required',
                              'people', '[]'::jsonb, 'total', 0);
  END IF;

  IF v_sort NOT IN ('name', 'title', 'email', 'company', 'date',
                    'employees', 'revenue', 'industry', 'country') THEN
    v_sort := 'date';
  END IF;
  IF v_type = 'all' THEN v_type := NULL; END IF;
  IF p_search IS NOT NULL AND btrim(p_search) <> '' THEN
    v_search := '%' || lower(btrim(p_search)) || '%';
  END IF;

  -- Empty arrays mean "no filter", never "a filter nothing passes".
  SELECT NULLIF(ARRAY(SELECT btrim(v) FROM unnest(COALESCE(p_employee_bands, '{}')) v WHERE btrim(v) <> ''), '{}')
    INTO v_emp;
  SELECT NULLIF(ARRAY(SELECT public.signal_revenue_band(v) FROM unnest(COALESCE(p_revenue_bands, '{}')) v
                      WHERE public.signal_revenue_band(v) IS NOT NULL), '{}')
    INTO v_rev;
  SELECT NULLIF(ARRAY(SELECT lower(btrim(v)) FROM unnest(COALESCE(p_industries, '{}')) v WHERE btrim(v) <> ''), '{}')
    INTO v_ind;

  v_cutoff := CASE lower(COALESCE(p_window, 'all'))
    WHEN 'day'   THEN (now() AT TIME ZONE 'utc')::date - 1
    WHEN 'week'  THEN (now() AT TIME ZONE 'utc')::date - 7
    WHEN 'month' THEN (now() AT TIME ZONE 'utc')::date - 30
    ELSE NULL
  END;

  WITH sigs AS (
    SELECT s.id, s.company_name, s.domain, s.signal_type, s.source_url,
           s.title AS signal_title, s.summary AS signal_summary, s.why_it_matters,
           s.signal_date, s.country AS signal_country, lower(s.company_name) AS company_key
    FROM public.public_signals s
    WHERE s.published
      AND (v_cutoff IS NULL OR s.signal_date >= v_cutoff)
      AND (v_type IS NULL OR s.signal_type = v_type)
  ), ppl AS MATERIALIZED (
    SELECT vp.company_key, vp.person_id, vp.full_name, vp.title,
           vp.linkedin_url, vp.photo_url, vp.email, vp.email_status
    FROM public.public_signal_visible_people vp
  ), joined AS (
    SELECT sg.id AS signal_id, sg.company_name, sg.domain, sg.signal_type,
           sg.source_url, sg.signal_date,
           sg.signal_title, sg.signal_summary, sg.why_it_matters,
           pc.employee_count, pc.employee_range, pc.revenue_range, pc.industry,
           pc.linkedin_industries, pc.naics_titles,
           COALESCE(pc.country, sg.signal_country) AS company_country,
           p.person_id, p.full_name, p.title, p.linkedin_url,
           p.photo_url, p.email, p.email_status
    FROM sigs sg
    JOIN ppl p ON p.company_key = sg.company_key
    LEFT JOIN public.public_signal_companies pc ON pc.company_key = sg.company_key
  ), per_person AS (
    -- Collapse across signals: keep the most recent signal for each person.
    SELECT j.*, row_number() OVER (
             PARTITION BY lower(btrim(j.linkedin_url))
             ORDER BY j.signal_date DESC,
                      (NULLIF(j.email, '') IS NOT NULL) DESC,
                      j.signal_id
           ) AS person_dup
    FROM joined j
  ), eligible AS (
    SELECT * FROM per_person
    WHERE person_dup = 1
      AND (p_has_email IS NULL
           OR (p_has_email AND NULLIF(email, '') IS NOT NULL)
           OR (NOT p_has_email AND NULLIF(email, '') IS NULL))
      AND (v_search IS NULL
           OR lower(company_name) LIKE v_search
           OR lower(COALESCE(domain, '')) LIKE v_search
           OR lower(COALESCE(full_name, '')) LIKE v_search
           OR lower(COALESCE(title, '')) LIKE v_search
           OR lower(COALESCE(email, '')) LIKE v_search)
      -- Firmographic filters. A company we have not enriched fails a set
      -- filter rather than slipping through it (see the auto-add gates).
      AND (v_emp IS NULL
           OR public.signal_employee_band(employee_count, employee_range) = ANY(v_emp))
      AND (v_rev IS NULL
           OR public.signal_revenue_band(revenue_range) = ANY(v_rev))
      AND (v_ind IS NULL
           OR lower(COALESCE(industry, '')) = ANY(v_ind))
  ), counted AS (
    SELECT count(*) AS total FROM eligible
  ), paged AS (
    SELECT * FROM eligible
    ORDER BY
      CASE WHEN v_dir = 'asc' THEN
        CASE v_sort
          WHEN 'name'     THEN lower(NULLIF(full_name, ''))
          WHEN 'title'    THEN lower(NULLIF(title, ''))
          WHEN 'email'    THEN lower(NULLIF(email, ''))
          WHEN 'company'  THEN lower(NULLIF(company_name, ''))
          WHEN 'industry' THEN lower(NULLIF(industry, ''))
          WHEN 'country'  THEN lower(NULLIF(company_country, ''))
        END
      END ASC NULLS LAST,
      CASE WHEN v_dir = 'desc' THEN
        CASE v_sort
          WHEN 'name'     THEN lower(NULLIF(full_name, ''))
          WHEN 'title'    THEN lower(NULLIF(title, ''))
          WHEN 'email'    THEN lower(NULLIF(email, ''))
          WHEN 'company'  THEN lower(NULLIF(company_name, ''))
          WHEN 'industry' THEN lower(NULLIF(industry, ''))
          WHEN 'country'  THEN lower(NULLIF(company_country, ''))
        END
      END DESC NULLS LAST,
      CASE WHEN v_sort = 'date' AND v_dir = 'asc'  THEN signal_date END ASC NULLS LAST,
      CASE WHEN v_sort = 'date' AND v_dir = 'desc' THEN signal_date END DESC NULLS LAST,
      CASE WHEN v_sort = 'employees' AND v_dir = 'asc'  THEN employee_count END ASC NULLS LAST,
      CASE WHEN v_sort = 'employees' AND v_dir = 'desc' THEN employee_count END DESC NULLS LAST,
      CASE WHEN v_sort = 'revenue' AND v_dir = 'asc'
           THEN public.signal_revenue_rank(revenue_range) END ASC NULLS LAST,
      CASE WHEN v_sort = 'revenue' AND v_dir = 'desc'
           THEN public.signal_revenue_rank(revenue_range) END DESC NULLS LAST,
      signal_id, person_id
    LIMIT v_limit OFFSET v_offset
  )
  SELECT jsonb_build_object(
    'ok', true,
    'total', (SELECT total FROM counted),
    'people', COALESCE(jsonb_agg(jsonb_build_object(
      'signal_id', signal_id,
      'person_id', person_id,
      'name', full_name,
      'title', title,
      'linkedin_url', linkedin_url,
      'photo_url', photo_url,
      'email', email,
      'email_status', email_status,
      'company', company_name,
      'domain', domain,
      'signal_type', signal_type,
      'signal_date', signal_date,
      'source_url', source_url,
      'signal_title', signal_title,
      'signal_summary', signal_summary,
      'why_it_matters', why_it_matters,
      'company_employee_count', employee_count,
      'company_employee_range', employee_range,
      'company_employee_band', public.signal_employee_band(employee_count, employee_range),
      'company_revenue_range', revenue_range,
      'company_industry', industry,
      'company_linkedin_industries', to_jsonb(linkedin_industries),
      'company_naics_titles', to_jsonb(naics_titles),
      'company_country', company_country
    )), '[]'::jsonb)
  ) INTO v_result FROM paged;

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION "public"."get_public_signals_feed"("p_limit" integer DEFAULT 50, "p_offset" integer DEFAULT 0, "p_search" "text" DEFAULT NULL::"text", "p_type" "text" DEFAULT NULL::"text", "p_window" "text" DEFAULT 'all'::"text", "p_sort" "text" DEFAULT 'latest'::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    SET "plan_cache_mode" TO 'force_custom_plan'
    AS $$
DECLARE
  v_result jsonb;
  v_signals jsonb;
BEGIN
  v_result := public.get_public_signals_feed_unfiltered(
    p_limit, p_offset, p_search, p_type, p_window, p_sort
  );

  SELECT COALESCE(jsonb_agg(
    jsonb_set(
      signal,
      '{people}',
      COALESCE((
        SELECT jsonb_agg(person)
        FROM jsonb_array_elements(COALESCE(signal -> 'people', '[]'::jsonb)) AS person
        WHERE public._public_signal_person_card_is_eligible(person)
      ), '[]'::jsonb),
      true
    )
  ), '[]'::jsonb)
  INTO v_signals
  FROM jsonb_array_elements(COALESCE(v_result -> 'signals', '[]'::jsonb)) AS signal;

  RETURN jsonb_set(v_result, '{signals}', v_signals, true);
END;
$$;

CREATE OR REPLACE FUNCTION "public"."get_public_signals_feed_unfiltered"("p_limit" integer DEFAULT 50, "p_offset" integer DEFAULT 0, "p_search" "text" DEFAULT NULL::"text", "p_type" "text" DEFAULT NULL::"text", "p_window" "text" DEFAULT 'all'::"text", "p_sort" "text" DEFAULT 'latest'::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    SET "plan_cache_mode" TO 'force_custom_plan'
    AS $_$
DECLARE
  v_limit  integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200);
  v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
  v_search text    := NULL;
  v_type   text    := NULLIF(lower(COALESCE(p_type, '')), '');
  v_cutoff date    := NULL;
  v_total  bigint  := 0;
  v_rows   jsonb   := '[]'::jsonb;
BEGIN
  IF p_search IS NOT NULL AND btrim(p_search) <> '' THEN
    v_search := '%' || lower(btrim(p_search)) || '%';
  END IF;
  IF v_type = 'all' THEN v_type := NULL; END IF;

  v_cutoff := CASE lower(COALESCE(p_window, 'all'))
    WHEN 'day'   THEN (now() AT TIME ZONE 'utc')::date - 1
    WHEN 'week'  THEN (now() AT TIME ZONE 'utc')::date - 7
    WHEN 'month' THEN (now() AT TIME ZONE 'utc')::date - 30
    ELSE NULL
  END;

  WITH ev AS MATERIALIZED (
    SELECT s.id, s.company_name, s.domain, s.country, s.location, s.signal_type,
           s.title, s.summary, s.why_it_matters, s.amount_label, s.amount_usd,
           s.signal_date, s.date_precision, s.source_key, s.source_label,
           s.source_url, s.confidence, s.quality_score, s.created_at,
           s.company_linkedin_url, s.logo_url, s.verified,
           lower(s.company_name) AS company_key
    FROM public.public_signals s
    WHERE s.published
      AND (v_cutoff IS NULL OR s.signal_date >= v_cutoff)
  ),
  agg AS (
    SELECT company_key,
           count(*)                        AS signal_count,
           array_agg(DISTINCT signal_type) AS event_types,
           bool_or(verified)               AS any_verified
    FROM ev
    GROUP BY company_key
  ),
  latest AS (
    SELECT DISTINCT ON (company_key) *
    FROM ev
    ORDER BY company_key, signal_date DESC, quality_score DESC, created_at DESC
  ),
  base AS (
    SELECT l.*, a.signal_count, a.event_types,
           (l.verified OR COALESCE(a.any_verified, false)) AS any_verified
    FROM latest l
    JOIN agg a USING (company_key)
    WHERE (v_type IS NULL OR v_type = ANY (a.event_types))
      AND (v_search IS NULL
           OR lower(l.company_name) LIKE v_search
           OR lower(COALESCE(l.domain,'')) LIKE v_search
           OR lower(COALESCE(l.summary,'')) LIKE v_search)
  ),
  counted AS (SELECT count(*) AS total FROM base),
  paged AS MATERIALIZED (
    SELECT *,
      row_number() OVER (
        ORDER BY
          CASE WHEN p_sort = 'company' THEN company_name END ASC,
          CASE WHEN p_sort = 'signals' THEN signal_count END DESC NULLS LAST,
          CASE WHEN p_sort = 'latest'  THEN created_at   END DESC NULLS LAST,
          signal_date DESC NULLS LAST,
          quality_score DESC NULLS LAST,
          company_name ASC
      ) AS page_rank
    FROM base
    ORDER BY page_rank
    LIMIT v_limit OFFSET v_offset
  ),
  tl AS (
    SELECT
      e.company_key,
      array_remove(array_agg(DISTINCT e.source_label), NULL) AS sources,
      jsonb_agg(
        jsonb_build_object(
          'id', e.id,
          'type', e.signal_type,
          'type_label', public._public_signal_type_label(e.signal_type),
          'date', e.signal_date,
          'date_precision', e.date_precision,
          'summary', e.summary,
          'title', e.title,
          'source', e.source_label,
          'source_url', e.source_url,
          'amount', e.amount_label,
          'amount_usd', e.amount_usd,
          'verified', e.verified,
          'quality_score', e.quality_score
        )
        ORDER BY e.signal_date DESC, e.quality_score DESC, e.verified DESC, e.id
      ) AS timeline
    FROM ev e
    WHERE e.company_key IN (SELECT company_key FROM paged)
    GROUP BY e.company_key
  ),
  ppl AS (
    SELECT
      ep.company_key,
      max(ep.company_people_count) AS people_count,
      jsonb_agg(
        jsonb_build_object(
          'name', public._public_signal_mask_name(ep.full_name),
          'title', ep.title,
          'has_linkedin', (ep.linkedin_url IS NOT NULL AND ep.linkedin_url <> ''),
          'photo_url', ep.photo_url,
          'avatar_url', ep.photo_url
        ) ORDER BY ep.person_rank
      ) FILTER (WHERE ep.person_rank <= 8) AS people
    FROM public.public_signal_eligible_people_cache ep
    WHERE ep.company_key IN (SELECT company_key FROM paged)
    GROUP BY ep.company_key
  )
  SELECT
    (SELECT total FROM counted),
    COALESCE(jsonb_agg(jsonb_build_object(
      'id', p.id,
      'company_id', public._public_signal_company_id(p.company_key),
      'company', p.company_name,
      'domain', p.domain,
      'country', p.country,
      'location', COALESCE(p.location, p.country),
      'type', p.signal_type,
      'type_label', public._public_signal_type_label(p.signal_type),
      'title', p.title,
      'summary', p.summary,
      'why_it_matters', p.why_it_matters,
      'amount', p.amount_label,
      'amount_usd', p.amount_usd,
      'date', p.signal_date,
      'date_precision', p.date_precision,
      'source', p.source_label,
      'source_key', p.source_key,
      'source_url', p.source_url,
      'confidence', p.confidence,
      'quality_score', p.quality_score,
      'verified', p.any_verified,
      'collected_at', p.created_at,
      'company_linkedin_url', p.company_linkedin_url,
      'logo_url', p.logo_url,
      'signal_count', p.signal_count,
      'mention_count', p.signal_count,
      'event_types', to_jsonb(p.event_types),
      'sources', to_jsonb(t.sources),
      'timeline', jsonb_path_query_array(t.timeline, '$[0 to 5]'),
      'people', COALESCE(pp.people, '[]'::jsonb)
    ) ORDER BY p.page_rank), '[]'::jsonb)
  INTO v_total, v_rows
  FROM paged p
  JOIN tl t USING (company_key)
  LEFT JOIN ppl pp USING (company_key);

  RETURN jsonb_build_object(
    'ok', true,
    'total_count', COALESCE(v_total, 0),
    'limit', v_limit,
    'offset', v_offset,
    'signals', COALESCE(v_rows, '[]'::jsonb)
  );
END;
$_$;

CREATE OR REPLACE FUNCTION "public"."get_public_signals_meta"() RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_meta jsonb;
  v_today jsonb;
  v_latest_day date;
BEGIN
  SELECT max(signal_date) INTO v_latest_day
  FROM public.public_signals WHERE published;

  WITH ev AS (
    SELECT s.*, lower(s.company_name) AS company_key
    FROM public.public_signals s WHERE s.published
  ),
  comp AS (
    SELECT company_key, count(*) AS signal_count, bool_or(verified) AS any_verified
    FROM ev GROUP BY company_key
  )
  SELECT jsonb_build_object(
    'generated_at', now(),
    'source_file', 'db:public_signals',
    'schema_version', 'db-1',
    'total_source_rows', (SELECT count(*) FROM ev),
    'event_count', (SELECT count(*) FROM ev),
    'public_count', (SELECT count(*) FROM comp),
    'companies_count', (SELECT count(*) FROM comp),
    'multi_signal_companies', (SELECT count(*) FROM comp WHERE signal_count > 1),
    'verified_count', (SELECT count(*) FROM ev WHERE verified),
    'date_range', jsonb_build_object(
      'start', (SELECT min(signal_date) FROM ev),
      'end',   (SELECT max(signal_date) FROM ev)
    ),
    'type_counts', COALESCE((
      SELECT jsonb_object_agg(signal_type, ct)
      FROM (SELECT signal_type, count(DISTINCT company_key) ct FROM ev GROUP BY signal_type) x
    ), '{}'::jsonb),
    'top_sources', COALESCE((
      SELECT jsonb_object_agg(source_label, ct)
      FROM (
        SELECT source_label, count(*) ct FROM ev
        WHERE source_label IS NOT NULL
        GROUP BY source_label ORDER BY ct DESC LIMIT 8
      ) x
    ), '{}'::jsonb)
  ) INTO v_meta;

  WITH ev AS (
    SELECT s.*, lower(s.company_name) AS company_key
    FROM public.public_signals s
    WHERE s.published AND s.signal_date = v_latest_day
  )
  SELECT jsonb_build_object(
    'date', v_latest_day,
    'companies', (SELECT count(DISTINCT company_key) FROM ev),
    'signals', (SELECT count(*) FROM ev),
    'funded', (SELECT count(*) FROM ev WHERE signal_type = 'funding'),
    'hiring', (SELECT count(*) FROM ev WHERE signal_type IN ('hiring','hiring_demand')),
    'verified', (SELECT count(*) FROM ev WHERE verified)
  ) INTO v_today;

  RETURN jsonb_build_object('ok', true, 'meta', v_meta, 'today', v_today);
END;
$$;

CREATE OR REPLACE FUNCTION "public"."get_table_source_refresh"("p_organization_id" "uuid", "p_list_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_original public.table_import_jobs%ROWTYPE;
  v_refresh public.table_source_refreshes%ROWTYPE;
  v_fields jsonb;
BEGIN
  PERFORM 1 FROM public.lead_lists l WHERE l.id = p_list_id AND l.organization_id = p_organization_id
    AND l.source_type = 'table' AND l.status IS DISTINCT FROM 'archived';
  IF NOT FOUND THEN
    RAISE SQLSTATE 'PT404' USING MESSAGE = 'Table not found.';
  END IF;

  SELECT * INTO v_original FROM public.original_table_source_import(p_organization_id, p_list_id);

  SELECT * INTO v_refresh FROM public.table_source_refreshes WHERE list_id = p_list_id;
  SELECT coalesce(jsonb_agg(jsonb_build_object('value', c.config->>'http_import_field', 'label', c.name)
    ORDER BY c.position, c.id), '[]'::jsonb) INTO v_fields
  FROM public.list_columns c
  WHERE c.list_id = p_list_id AND c.organization_id = p_organization_id AND c.config ? 'http_import_field';

  IF v_original.source IS DISTINCT FROM 'http_api' AND v_original.id IS NOT NULL THEN
    v_fields := jsonb_build_array(jsonb_build_object('value', 'provider_identity', 'label', 'Provider record identity'));
  END IF;
  RETURN jsonb_build_object(
    'supported', v_original.id IS NOT NULL,
    'source', CASE WHEN v_original.source = 'http_api' THEN 'http_api'
                   WHEN v_original.id IS NOT NULL THEN 'finder' END,
    'schedule', coalesce(v_refresh.schedule, 'off'),
    'mode', coalesce(v_refresh.mode, 'append'),
    'identity_field', coalesce(v_refresh.identity_field,
      CASE WHEN v_original.id IS NOT NULL AND v_original.source <> 'http_api' THEN 'provider_identity' END),
    'identity_fields', v_fields,
    'max_rows', coalesce(v_refresh.max_rows, least(coalesce(v_original.max_rows, 1000), 50000)),
    'next_refresh_at', v_refresh.next_refresh_at
  );
END;
$$;

ALTER FUNCTION "public"."get_table_source_refresh"("p_organization_id" "uuid", "p_list_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_user_org_role"("p_user_id" "uuid", "p_organization_id" "uuid") RETURNS character varying
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_role varchar;
begin
  if public.is_super_admin(p_user_id) then
    return 'super_admin';
  end if;

  select member.role into v_role
  from public.organization_members as member
  where member.user_id = p_user_id
    and member.organization_id = p_organization_id;

  return v_role;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."guard_table_dedupe_value"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  selected_key text;
  candidate jsonb;
BEGIN
  SELECT c.key INTO selected_key
  FROM public.table_dedupe_rules rule
  JOIN public.list_columns c ON c.id = rule.column_id AND c.list_id = rule.list_id AND c.organization_id = rule.organization_id
  WHERE rule.list_id = NEW.list_id AND rule.organization_id = NEW.organization_id;
  IF NOT FOUND THEN RETURN NEW; END IF;
  candidate := NEW.data->selected_key;
  IF candidate IS NULL OR jsonb_typeof(candidate) NOT IN ('string', 'number', 'boolean')
    OR (jsonb_typeof(candidate) = 'string' AND btrim(candidate #>> '{}') = '') THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.list_id = OLD.list_id AND (OLD.data->selected_key) IS NOT DISTINCT FROM candidate
     THEN RETURN NEW; END IF;

  -- Normalize equivalent JSON number representations for the advisory lock.
  IF jsonb_typeof(candidate) = 'number' THEN
    candidate := to_jsonb(trim_scale((candidate #>> '{}')::numeric));
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('table-dedupe:' || NEW.list_id::text || ':' || candidate::text, 0));
  IF EXISTS (
    SELECT 1 FROM public.list_rows r WHERE r.list_id = NEW.list_id AND r.organization_id = NEW.organization_id
      AND r.id IS DISTINCT FROM NEW.id
      AND (TG_OP = 'UPDATE' OR r.dedupe_key IS DISTINCT FROM NEW.dedupe_key)
      AND r.data @> jsonb_build_object(selected_key, candidate) AND r.data->selected_key = candidate
  ) THEN
    IF TG_OP = 'INSERT' THEN RETURN NULL; END IF;
    RAISE EXCEPTION 'A row already has this deduplication value.' USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."guard_table_dedupe_value"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."guard_table_rerun_dependencies"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  input_keys text[];
BEGIN
  input_keys := public.table_rerun_inputs(NEW.type, NEW.config);
  IF cardinality(input_keys) = 0 THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('table-dependencies:' || NEW.list_id, 0));
  IF EXISTS (
    WITH RECURSIVE parents(key) AS (
      SELECT unnest(input_keys)
      UNION
      SELECT upstream.key
      FROM parents p
      JOIN public.list_columns c ON c.list_id = NEW.list_id AND c.organization_id = NEW.organization_id AND c.key = p.key
      CROSS JOIN LATERAL (
        SELECT unnest(public.table_rerun_inputs(c.type, c.config)) AS key
        UNION
        SELECT producer.key
        FROM public.list_columns producer
        WHERE c.config->'http_output' = 'true'::jsonb AND producer.id::text = c.config->>'from_column_id'
          AND producer.list_id = c.list_id AND producer.organization_id = c.organization_id
          AND producer.config->>'kind' = 'http_request'
          AND producer.config->'response_outputs' @> jsonb_build_array(jsonb_build_object('key', c.key))
      ) upstream
      WHERE c.id <> NEW.id
    )
    SELECT 1 FROM parents p WHERE p.key = NEW.key OR
      (NEW.config->>'kind' = 'http_request' AND
       NEW.config->'response_outputs' @> jsonb_build_array(jsonb_build_object('key', p.key)))
  ) THEN
    RAISE EXCEPTION 'A column cannot depend on itself, directly or through another column.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."guard_table_rerun_dependencies"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."handle_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_full_name TEXT;
  v_org_id UUID;
  v_org_slug TEXT;
  v_org_name TEXT;
BEGIN
  IF NEW.raw_user_meta_data->>'source' = 'community_signup' THEN
    RETURN NEW;
  END IF;

  v_full_name := COALESCE(
    NEW.raw_user_meta_data->>'full_name',
    NEW.raw_user_meta_data->>'name',
    split_part(NEW.email, '@', 1)
  );

  v_org_slug := LOWER(REPLACE(split_part(NEW.email, '@', 1), '.', '-')) || '-' || SUBSTRING(NEW.id::TEXT, 1, 8);
  v_org_name := COALESCE(v_full_name, split_part(NEW.email, '@', 1)) || '''s Workspace';

  INSERT INTO organizations (
    name, slug, type, status, plan_tier, subscription_status, settings, limits, current_usage
  ) VALUES (
    v_org_name,
    v_org_slug,
    'standalone',
    'active',
    'free',
    'pending_checkout',
    '{}'::jsonb,
    '{}'::jsonb,
    jsonb_build_object(
      'daily', jsonb_build_object('generations', 0, 'cost', 0, 'date', CURRENT_DATE::TEXT),
      'monthly', jsonb_build_object('generations', 0, 'cost', 0, 'month', TO_CHAR(CURRENT_DATE, 'YYYY-MM')),
      'all_time', jsonb_build_object('generations', 0, 'cost', 0)
    )
  )
  RETURNING id INTO v_org_id;

  INSERT INTO users (id, email, full_name, organization_id, role, avatar_url, is_super_admin)
  VALUES (NEW.id, NEW.email, v_full_name, v_org_id, 'owner', NEW.raw_user_meta_data->>'avatar_url', false);

  INSERT INTO organization_members (user_id, organization_id, role, is_primary_owner)
  VALUES (NEW.id, v_org_id, 'owner', true);

  INSERT INTO organization_settings (organization_id, onboarding_completed, onboarding_step)
  VALUES (v_org_id, false, 'welcome');

  BEGIN
    PERFORM public.apply_skool_membership(NEW.email);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Skool check in handle_new_user failed: %', SQLERRM;
  END;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'Error in handle_new_user: %', SQLERRM;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION "public"."import_meta_form_lead_batch"("p_organization_id" "uuid", "p_rows" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $_$
declare
  pending_rows jsonb;
  import_counts jsonb;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Meta leads must be an array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > 100 or exists (
    select 1 from jsonb_array_elements(p_rows) as entry(row)
    where jsonb_typeof(entry.row) <> 'object'
      or coalesce(entry.row->>'meta_lead_id', '') !~ '^[0-9]{1,32}$'
  ) then
    raise exception 'Invalid Meta lead batch' using errcode = '22023';
  end if;
  if (
    select count(distinct entry.row->>'meta_lead_id')
    from jsonb_array_elements(p_rows) as entry(row)
  ) <> jsonb_array_length(p_rows) then
    raise exception 'Repeated Meta lead in the batch' using errcode = '22023';
  end if;

  -- Serialize Meta imports within one workspace, for both retries and CRM
  -- email matches across imports of different forms.
  perform pg_advisory_xact_lock(hashtextextended('meta-leads/' || p_organization_id::text, 0));

  select coalesce(jsonb_agg(entry.row order by entry.position), '[]'::jsonb)
  into pending_rows
  from jsonb_array_elements(p_rows) with ordinality as entry(row, position)
  where not exists (
    select 1 from public.meta_lead_import_receipts as receipt
    where receipt.organization_id = p_organization_id
      and receipt.meta_lead_id = entry.row->>'meta_lead_id'
  );

  with contacts as materialized (
    select result.idx, result.contact_id, result.status
    from public.bulk_import_contacts(
      p_organization_id, pending_rows, null, true, 'facebook_lead_ads', true
    ) as result
  ), receipts as (
    insert into public.meta_lead_import_receipts (organization_id, meta_lead_id, contact_id)
    select p_organization_id, pending_rows->contacts.idx->>'meta_lead_id', contacts.contact_id
    from contacts
    where contacts.contact_id is not null and contacts.status in ('created', 'existing')
    returning meta_lead_id
  )
  select jsonb_build_object(
    'created', count(*) filter (where contacts.status = 'created' and receipts.meta_lead_id is not null),
    'matched', count(*) filter (where contacts.status = 'existing' and receipts.meta_lead_id is not null),
    'alreadyImported', jsonb_array_length(p_rows) - jsonb_array_length(pending_rows),
    'skipped', jsonb_array_length(pending_rows) - count(receipts.meta_lead_id)
  )
  into import_counts
  from contacts
  left join receipts on receipts.meta_lead_id = pending_rows->contacts.idx->>'meta_lead_id';

  return import_counts;
end;
$_$;

ALTER FUNCTION "public"."import_meta_form_lead_batch"("p_organization_id" "uuid", "p_rows" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."initialize_campaign_leads"("p_campaign_id" "uuid") RETURNS TABLE("leads_added" integer, "leads_excluded" integer, "total_in_list" integer)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_campaign RECORD;
  v_total_in_list INTEGER := 0;
  v_leads_added INTEGER := 0;
  v_leads_excluded INTEGER := 0;
  v_org_id UUID;
  v_list_ids UUID[];
  v_member_ids UUID[];
BEGIN
  SELECT * INTO v_campaign FROM linkedin_campaigns WHERE id = p_campaign_id;

  IF v_campaign IS NULL THEN
    RAISE EXCEPTION 'Campaign not found: %', p_campaign_id;
  END IF;

  v_org_id := v_campaign.organization_id;
  PERFORM public.assert_smart_segment_org_access(v_org_id);

  v_list_ids := COALESCE(NULLIF(v_campaign.lead_list_ids, '{}'),
    CASE WHEN v_campaign.lead_list_id IS NOT NULL THEN ARRAY[v_campaign.lead_list_id] ELSE '{}' END);

  IF cardinality(v_list_ids) = 0 THEN
    RAISE EXCEPTION 'Campaign has no lead list selected';
  END IF;

  SELECT coalesce(array_agg(s.contact_id),'{}'::uuid[]),count(*)::integer
  INTO v_member_ids,v_total_in_list
  FROM public.lead_source_contacts(v_org_id,v_list_ids) s;

  v_member_ids := public.filter_contact_ids_by_criteria(
    v_org_id, v_member_ids, COALESCE(v_campaign.enroll_filter_criteria, '{}'::jsonb)
  );

  v_member_ids := public.filter_contact_ids_by_pipeline_gate(
    v_org_id, v_list_ids, 'linkedin_campaign', p_campaign_id, v_member_ids
  );

  ALTER TABLE campaign_lead_progress DISABLE TRIGGER trg_update_campaign_metrics;

  WITH members AS (
    SELECT s.contact_id,s.first_added
    FROM public.lead_source_contacts(v_org_id,v_list_ids) s
    WHERE s.contact_id=ANY(v_member_ids)
  ),
  eligible_leads AS (
    SELECT
      m.contact_id,
      ROW_NUMBER() OVER (ORDER BY m.first_added,m.contact_id) AS rn
    FROM members m
    JOIN crm_contacts c ON c.id = m.contact_id
    WHERE (
        v_campaign.exclusion_list_ids IS NULL
        OR array_length(v_campaign.exclusion_list_ids, 1) IS NULL
        OR NOT EXISTS (
          SELECT 1 FROM lead_list_members exc
          WHERE exc.contact_id = m.contact_id
            AND exc.list_id = ANY(v_campaign.exclusion_list_ids)
        )
      )
      AND COALESCE(c.status, '') NOT IN ('unsubscribed', 'do_not_contact', 'bounced')
      AND COALESCE(c.outreach_status, '') NOT IN ('unsubscribed', 'do_not_contact', 'bounced')
      AND NOT EXISTS (
        SELECT 1 FROM campaign_lead_progress clp
        WHERE clp.campaign_id = p_campaign_id
          AND clp.contact_id = m.contact_id
      )
      AND NOT public.contact_excluded_by_campaign_history(
        v_org_id, p_campaign_id, m.contact_id,
        v_campaign.exclude_other_campaigns,
        v_campaign.exclude_same_sender,
        v_campaign.sender_account_ids
      )
  )
  INSERT INTO campaign_lead_progress (
    campaign_id, contact_id, status, current_node_id,
    next_action_at, variation_index, is_test_contact, created_at, updated_at
  )
  SELECT
    p_campaign_id, el.contact_id, 'pending', NULL,
    NOW(), (el.rn % 2)::INTEGER, false, NOW(), NOW()
  FROM eligible_leads el;

  GET DIAGNOSTICS v_leads_added = ROW_COUNT;
  v_leads_excluded := v_total_in_list - v_leads_added;

  ALTER TABLE campaign_lead_progress ENABLE TRIGGER trg_update_campaign_metrics;

  UPDATE linkedin_campaigns
  SET
    total_leads = (
      SELECT COUNT(*) FROM campaign_lead_progress
      WHERE campaign_id = p_campaign_id
    ),
    updated_at = NOW()
  WHERE id = p_campaign_id;

  RETURN QUERY SELECT v_leads_added, v_leads_excluded, v_total_in_list;
END;
$$;

CREATE OR REPLACE FUNCTION "public"."keep_manual_reply_intent"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if new.lead_intent_manually_set_at is distinct from old.lead_intent_manually_set_at then
    new.lead_intent_manually_set_at := clock_timestamp();
  elsif old.lead_intent_manually_set_at is not null then
    -- Let a subsequent inbound reply establish a new classification. Retries,
    -- provider label syncs, and outbound messages cannot replace a correction.
    if exists (
      select 1
      from public.crm_messages
      where conversation_id = old.id
        and direction = 'inbound'
        and created_at > old.lead_intent_manually_set_at
    ) then
      new.lead_intent_manually_set_at := null;
    else
      new.lead_intent := old.lead_intent;
    end if;
  end if;
  return new;
end;
$$;

ALTER FUNCTION "public"."keep_manual_reply_intent"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."kick_csv_import_queue"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_url text := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'supabase_url')
    || '/functions/v1/process-csv-import';
  v_headers jsonb := jsonb_build_object(
    'Content-Type', 'application/json',
    'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'supabase_service_role_key')
  );
  v_id uuid;
BEGIN
  FOR v_id IN
    SELECT id FROM csv_import_jobs
    WHERE status = 'running' AND updated_at < now() - interval '3 minutes'
    LIMIT 20
  LOOP
    PERFORM net.http_post(url := v_url, headers := v_headers,
      body := jsonb_build_object('jobId', v_id), timeout_milliseconds := 60000);
    RAISE LOG '[csv-import-queue] re-invoked stalled job %', v_id;
  END LOOP;

  FOR v_id IN SELECT * FROM dispatch_csv_import_jobs()
  LOOP
    PERFORM net.http_post(url := v_url, headers := v_headers,
      body := jsonb_build_object('jobId', v_id), timeout_milliseconds := 60000);
    RAISE LOG '[csv-import-queue] started queued job %', v_id;
  END LOOP;
END;
$$;

ALTER FUNCTION "public"."kick_csv_import_queue"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."kick_workflow_runner"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  PERFORM net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'supabase_url') || '/functions/v1/workflow-runner',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'supabase_service_role_key')
    ),
    body := '{"action": "work"}'::jsonb,
    timeout_milliseconds := 5000
  );
END $$;

ALTER FUNCTION "public"."kick_workflow_runner"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."lead_list_processing_ready_stages"("p_list_id" "uuid") RETURNS SETOF "text"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  -- Distinct stages with waiting (pending/retry) items in one list, by skip scan on
  -- idx_llpi_claim_line: one index probe per stage.
  WITH RECURSIVE s AS (
    (SELECT i.stage FROM public.lead_list_processing_items i
      WHERE i.lead_list_id = p_list_id AND i.status IN ('pending', 'retry')
      ORDER BY i.stage LIMIT 1)
    UNION ALL
    SELECT (SELECT i.stage FROM public.lead_list_processing_items i
             WHERE i.lead_list_id = p_list_id AND i.status IN ('pending', 'retry') AND i.stage > s.stage
             ORDER BY i.stage LIMIT 1)
    FROM s WHERE s.stage IS NOT NULL
  )
  SELECT s.stage FROM s WHERE s.stage IS NOT NULL;
$$;

ALTER FUNCTION "public"."lead_list_processing_ready_stages"("p_list_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."library_signal_matches"("cfg" "jsonb", "s" "public"."public_signals", "pc" "public"."public_signal_companies") RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT s.published
    AND (coalesce(jsonb_array_length(cfg->'types'), 0) = 0
         OR cfg->'types' ? s.signal_type)
    AND (coalesce(jsonb_array_length(cfg->'countries'), 0) = 0
         OR cfg->'countries' ? upper(replace(coalesce(pc.country, s.country, ''), 'UK', 'GB')))
    AND (coalesce(jsonb_array_length(cfg->'employee_bands'), 0) = 0
         OR cfg->'employee_bands' ? coalesce(signal_employee_band(pc.employee_count, pc.employee_range), ''))
    AND (nullif(btrim(cfg->>'keywords'), '') IS NULL
         OR EXISTS (
           SELECT 1 FROM regexp_split_to_table(cfg->>'keywords', '\s*,\s*') k
           WHERE btrim(k) <> ''
             AND lower(concat_ws(' ', s.company_name, s.title, s.summary, pc.industry)) LIKE '%' || lower(btrim(k)) || '%'
         ));
$$;

ALTER FUNCTION "public"."library_signal_matches"("cfg" "jsonb", "s" "public"."public_signals", "pc" "public"."public_signal_companies") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."library_signal_row_data"("s" "public"."public_signals", "pc" "public"."public_signal_companies") RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object(
    'company_name',     s.company_name,
    'company_url',      nullif(lower(s.domain), ''),
    'company_linkedin', nullif(s.company_linkedin_url, ''),
    'signal_type',      _public_signal_type_label(s.signal_type),
    'signal_detail',    coalesce(nullif(s.title, ''), s.summary),
    'why_it_matters',   nullif(s.why_it_matters, ''),
    'amount',           nullif(s.amount_label, ''),
    'signal_date',      to_char(s.signal_date, 'YYYY-MM-DD'),
    'source',           nullif(s.source_label, ''),
    'evidence_url',     nullif(s.source_url, ''),
    'country',          nullif(coalesce(pc.country, s.country), ''),
    'industry',         nullif(pc.industry, ''),
    'employee_count',   coalesce(pc.employee_count::text, nullif(pc.employee_range, '')),
    'detected_at',      to_char(s.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD')
  ));
$$;

ALTER FUNCTION "public"."library_signal_row_data"("s" "public"."public_signals", "pc" "public"."public_signal_companies") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."link_signal_table"("p_subscription_id" "uuid", "p_table_id" "uuid" DEFAULT NULL::"uuid", "p_name" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_sub    pack_subscriptions%ROWTYPE;
  v_table  uuid;
  v_people boolean;
BEGIN
  SELECT * INTO v_sub FROM pack_subscriptions WHERE id = p_subscription_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Signal % not found', p_subscription_id;
  END IF;
  v_people := signal_pack_is_people(v_sub.pack_key);

  IF p_table_id IS NOT NULL THEN
    UPDATE lead_lists
    SET source_config = jsonb_set(
          source_config, '{signal_subscription_ids}',
          (SELECT coalesce(jsonb_agg(DISTINCT x), '[]'::jsonb)
           FROM jsonb_array_elements_text(coalesce(source_config->'signal_subscription_ids', '[]'::jsonb) || to_jsonb(p_subscription_id::text)) x))
    WHERE id = p_table_id
      AND organization_id = v_sub.organization_id
      AND source_type = 'table'
      AND source_config->>'kind' = 'signal'
    RETURNING id INTO v_table;
    IF v_table IS NULL THEN
      RAISE EXCEPTION 'Table % is not a signal table in this workspace', p_table_id;
    END IF;
  ELSE
    v_table := signal_table_for(v_sub.organization_id, p_subscription_id);
  END IF;

  IF v_table IS NULL THEN
    INSERT INTO lead_lists (organization_id, name, description, source_type, source_config, lead_count)
    VALUES (
      v_sub.organization_id,
      left(coalesce(nullif(trim(p_name), ''), nullif(v_sub.name, ''), initcap(replace(v_sub.pack_key, '_', ' '))), 120),
      CASE WHEN v_people THEN 'People found by this signal. New ones are added each time it runs.'
           ELSE 'Companies found by this signal. New ones are added each time it runs.' END,
      'table',
      jsonb_build_object('kind', 'signal', 'signal_subscription_id', p_subscription_id,
                         'signal_subscription_ids', jsonb_build_array(p_subscription_id), 'pack_key', v_sub.pack_key),
      0
    )
    RETURNING id INTO v_table;

    IF NOT v_people THEN
      INSERT INTO list_columns (list_id, organization_id, key, name, type, width, hidden, position, config)
      SELECT v_table, v_sub.organization_id, c.key, c.name, c.type, c.width, c.hidden, c.pos, '{"source":"signal"}'::jsonb
      FROM (VALUES
        ('company_name',     'Company',          'text',   220, false, 0),
        ('company_url',      'Domain',           'url',    180, false, 1),
        ('signal_type',      'Signal',           'text',   150, false, 2),
        ('signal_detail',    'What happened',    'text',   280, false, 3),
        ('signal_date',      'Signal date',      'text',   120, false, 4),
        ('evidence_url',     'Evidence',         'url',    180, false, 5),
        ('icp_score',        'ICP score',        'number', 100, false, 6),
        ('signal_status',    'Status',           'text',   120, false, 7),
        ('detected_at',      'Detected',         'text',   120, false, 8),
        ('industry',         'Industry',         'text',   200, false, 9),
        ('employee_count',   'Employees',        'text',   120, false, 10),
        ('company_linkedin', 'Company LinkedIn', 'url',    180, false, 11),
        ('icp_reasoning',    'ICP reasoning',    'text',   260, true,  12)
      ) AS c(key, name, type, width, hidden, pos)
      ON CONFLICT (list_id, key) DO NOTHING;
    END IF;
  END IF;

  IF v_people THEN
    PERFORM ensure_signal_people_columns(v_table, v_sub.organization_id);
    PERFORM upsert_signal_people(p_subscription_id, coalesce((
      SELECT jsonb_agg(jsonb_build_object('linkedin_url', p.url, 'data', p.data, 'keys', p.keys))
      FROM (
        SELECT signal_person_url(a.data) AS url,
               (array_agg(jsonb_strip_nulls(jsonb_build_object(
                  'full_name',     a.data->>'company_name',
                  'title',         coalesce(a.data->'raw_signal'->'actor'->>'position', a.data->'raw_signal'->>'engager_headline'),
                  'linkedin_url',  signal_person_url(a.data),
                  'signal_type',   CASE v_sub.pack_key WHEN 'linkedin_post_engagement' THEN 'Competitor audience'
                                     WHEN 'linkedin_post_intent' THEN 'Topic intent' ELSE 'Your audience' END,
                  'signal_detail', a.signal_detail,
                  'comment',       nullif(a.data->'raw_signal'->>'commentary', ''),
                  'engaged_with',  signal_profile_label(a.data->'raw_signal'->>'monitored_profile'),
                  'post_url',      nullif(split_part(coalesce(a.data->'raw_signal'->>'post_url', a.data->>'evidence_url', ''), '?', 1), ''),
                  'detected_at',   to_char(a.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD'),
                  'icp_score',     a.icp_score,
                  'icp_reasoning', a.data->>'icp_reasoning',
                  'signal_status', CASE a.outcome WHEN 'enrolled' THEN 'ICP fit' WHEN 'review_pending' THEN 'Needs review'
                                     WHEN 'dropped_below_threshold' THEN 'Below ICP fit' END
                )) ORDER BY a.created_at DESC))[1] AS data,
               jsonb_agg(DISTINCT lower(coalesce(a.data->>'evidence_url', a.id::text) || '|' ||
                 coalesce(a.data->'raw_signal'->>'type', a.data->'raw_signal'->>'engagement_kind', 'signal'))) AS keys
        FROM signal_activity_log a
        WHERE a.subscription_id = p_subscription_id
          AND signal_person_url(a.data) IS NOT NULL
        GROUP BY 1
      ) p
    ), '[]'::jsonb));
  ELSE
    INSERT INTO list_rows (list_id, organization_id, data, dedupe_key, created_at)
    SELECT v_table, a.organization_id, signal_activity_row_data(a), signal_activity_row_key(a), a.created_at
    FROM signal_activity_log a
    WHERE a.subscription_id = p_subscription_id
      AND a.outcome IN ('enrolled', 'review_pending')
    ON CONFLICT (list_id, dedupe_key) DO NOTHING;
  END IF;

  RETURN v_table;
END;
$$;

ALTER FUNCTION "public"."link_signal_table"("p_subscription_id" "uuid", "p_table_id" "uuid", "p_name" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."link_skool_member_to_org"("p_email" "text", "p_org_id" "uuid") RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_member public.skool_members%ROWTYPE;
BEGIN
  SELECT * INTO v_member FROM public.skool_members WHERE email = lower(btrim(p_email)) FOR UPDATE;
  IF NOT FOUND OR v_member.status <> 'active' THEN
    RETURN 'not_member';
  END IF;
  IF v_member.claimed_organization_id IS NOT NULL AND v_member.claimed_organization_id <> p_org_id THEN
    RETURN 'claimed_elsewhere';
  END IF;
  UPDATE public.skool_members
     SET claimed_organization_id = p_org_id,
         claimed_at = COALESCE(claimed_at, now()),
         updated_at = now()
   WHERE email = v_member.email;
  RETURN public.apply_skool_membership(v_member.email);
END;
$$;

ALTER FUNCTION "public"."link_skool_member_to_org"("p_email" "text", "p_org_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."list_automations"("p_organization_id" "uuid") RETURNS TABLE("kind" "text", "id" "uuid", "name" "text", "status" "text", "raw_status" "text", "starts_when" "text"[], "steps" "text"[], "channels" "text"[], "in_it" bigint, "total" bigint, "replied" bigint, "replied_7d" bigint, "needs" "text", "created_at" timestamp with time zone, "updated_at" timestamp with time zone)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
#variable_conflict use_column
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND public.get_user_org_role(auth.uid(), p_organization_id) IS NULL THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH
  camp AS (
    SELECT c.* FROM public.linkedin_campaigns c WHERE c.organization_id = p_organization_id
  ),
  camp_stats AS (
    SELECT p.campaign_id,
           count(*) FILTER (WHERE p.status IN ('pending', 'in_progress', 'waiting')) AS in_it,
           count(*) AS total,
           count(*) FILTER (WHERE p.replied_at IS NOT NULL) AS replied,
           count(*) FILTER (WHERE p.replied_at >= now() - interval '7 days') AS replied_7d
    FROM public.campaign_lead_progress p
    WHERE p.campaign_id IN (SELECT camp.id FROM camp)
      AND NOT COALESCE(p.is_test_contact, false)
    GROUP BY p.campaign_id
  ),
  seq AS (
    SELECT s.* FROM public.email_sequences s WHERE s.organization_id = p_organization_id
  ),
  seq_stats AS (
    SELECT e.sequence_id,
           count(*) FILTER (WHERE e.status IN ('active', 'paused')) AS in_it,
           count(*) AS total,
           count(*) FILTER (WHERE e.status = 'replied') AS replied
    FROM public.email_sequence_enrollments e
    WHERE e.sequence_id IN (SELECT seq.id FROM seq)
    GROUP BY e.sequence_id
  ),
  seq_replied_7d AS (
    SELECT e.sequence_id, count(*) AS n
    FROM public.email_sequence_enrollments e
    WHERE e.sequence_id IN (SELECT seq.id FROM seq)
      AND e.status = 'replied'
      AND e.updated_at >= now() - interval '7 days'
    GROUP BY e.sequence_id
  ),
  followup_targets AS (
    SELECT DISTINCT r.target_sequence_id AS sequence_id
    FROM public.email_sequence_followup_rules r
    WHERE r.organization_id = p_organization_id AND r.is_active AND r.target_sequence_id IS NOT NULL
  ),
  ready_mailboxes AS (
    SELECT m.id FROM public.email_mailboxes m
    WHERE m.organization_id = p_organization_id AND m.status = 'ready' AND m.imap_connected
  ),
  wf AS (
    SELECT w.* FROM public.workflows w
    WHERE w.organization_id = p_organization_id AND w.archived_at IS NULL
  ),
  wf_stats AS (
    SELECT r.workflow_id,
           count(*) FILTER (WHERE r.status NOT IN ('done', 'failed', 'cancelled', 'canceled')) AS in_it,
           count(*) AS total,
           count(*) FILTER (WHERE r.status = 'failed' AND r.created_at >= now() - interval '7 days') AS failed_7d
    FROM public.workflow_runs r
    WHERE r.workflow_id IN (SELECT wf.id FROM wf) AND NOT COALESCE(r.is_test, false)
    GROUP BY r.workflow_id
  )

  SELECT
    'campaign'::text,
    c.id,
    c.name::text,
    CASE c.status WHEN 'active' THEN 'live' WHEN 'paused' THEN 'paused' WHEN 'completed' THEN 'done' ELSE 'draft' END,
    c.status::text,
    COALESCE(NULLIF(ARRAY(
      SELECT DISTINCT t.token FROM (
        SELECT 'segment'::text AS token
        WHERE c.auto_enroll_new_members
          AND (cardinality(COALESCE(c.lead_list_ids, '{}'::uuid[])) > 0 OR c.lead_list_id IS NOT NULL)
        UNION ALL
        SELECT CASE tr->>'type'
                 WHEN 'signal' THEN 'signal'
                 WHEN 'list_member_added' THEN 'segment'
                 WHEN 'integration_event' THEN 'webhook'
                 ELSE 'inbox'
               END
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(c.entry_triggers) = 'array' THEN c.entry_triggers ELSE '[]'::jsonb END) tr
        WHERE COALESCE((tr->>'enabled')::boolean, true)
      ) t
    ), '{}'::text[]), ARRAY['hand']),
    ARRAY(
      SELECT n->>'type'
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(c.sequence_nodes) = 'array' THEN c.sequence_nodes ELSE '[]'::jsonb END) n
      WHERE COALESCE(n->>'type', '') NOT IN ('', 'start', 'end')
      ORDER BY CASE WHEN jsonb_typeof(n->'position'->'y') = 'number' THEN (n->'position'->>'y')::numeric END NULLS LAST,
               CASE WHEN jsonb_typeof(n->'position'->'x') = 'number' THEN (n->'position'->>'x')::numeric END NULLS LAST
      LIMIT 8
    ),
    ARRAY(
      SELECT DISTINCT ch.channel FROM (
        SELECT CASE
                 WHEN n->>'type' IN ('connectionRequest', 'message', 'inmail', 'viewProfile', 'follow', 'likePost',
                                     'warmupEngagement', 'conditionConnection', 'conditionOpenProfile') THEN 'linkedin'
                 WHEN n->>'type' IN ('email', 'conditionEmailOpened', 'conditionEmailClicked', 'sendToSmartlead',
                                     'sendToInstantly', 'sendToPlusVibe', 'sendToLeadConnector', 'sendToZapMail') THEN 'email'
                 WHEN n->>'type' IN ('whatsappMessage', 'whatsappCheckNumber', 'whatsappTemplate') THEN 'whatsapp'
                 WHEN n->>'type' IN ('instagramDm', 'instagramFollow', 'instagramLikePost') THEN 'instagram'
                 WHEN n->>'type' = 'smsMessage' THEN 'sms'
                 WHEN n->>'type' = 'telegramMessage' THEN 'telegram'
               END AS channel
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(c.sequence_nodes) = 'array' THEN c.sequence_nodes ELSE '[]'::jsonb END) n
      ) ch
      WHERE ch.channel IS NOT NULL
    ),
    COALESCE(cs.in_it, 0),
    COALESCE(cs.total, 0),
    COALESCE(cs.replied, 0),
    COALESCE(cs.replied_7d, 0),
    CASE
      WHEN c.status = 'active'
       AND cardinality(COALESCE(c.sender_account_ids, '{}'::uuid[])) > 0
       AND NOT EXISTS (
         SELECT 1 FROM public.unipile_accounts a
         WHERE a.id = ANY(c.sender_account_ids) AND a.organization_id = p_organization_id AND a.status = 'active'
       )
      THEN 'No connected sender'
    END,
    c.created_at,
    c.updated_at
  FROM camp c
  LEFT JOIN camp_stats cs ON cs.campaign_id = c.id

  UNION ALL

  SELECT
    'sequence'::text,
    s.id,
    s.name,
    CASE s.status WHEN 'active' THEN 'live' WHEN 'paused' THEN 'paused' ELSE 'draft' END,
    s.status,
    COALESCE(NULLIF(ARRAY(
      SELECT DISTINCT t.token FROM (
        SELECT 'segment'::text AS token
        WHERE s.auto_enroll_new_members
          AND (cardinality(COALESCE(s.lead_list_ids, '{}'::uuid[])) > 0 OR s.lead_list_id IS NOT NULL)
        UNION ALL
        SELECT 'inbox' WHERE EXISTS (SELECT 1 FROM followup_targets f WHERE f.sequence_id = s.id)
      ) t
    ), '{}'::text[]), ARRAY['hand']),
    ARRAY(
      SELECT COALESCE(NULLIF(st->>'type', ''), 'email')
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(s.steps) = 'array' THEN s.steps ELSE '[]'::jsonb END) WITH ORDINALITY AS x(st, ord)
      ORDER BY x.ord
      LIMIT 8
    ),
    ARRAY['email']::text[],
    COALESCE(ss.in_it, 0),
    COALESCE(ss.total, 0),
    COALESCE(ss.replied, 0),
    COALESCE(sr.n, 0),
    CASE
      WHEN s.status = 'active' AND NOT EXISTS (
        SELECT 1 FROM ready_mailboxes rm
        WHERE COALESCE(s.settings->'mailbox_selection'->>'mode', '') = 'auto'
           OR NOT EXISTS (
             SELECT 1 FROM jsonb_array_elements_text(
               CASE WHEN jsonb_typeof(s.settings->'mailbox_ids') = 'array' THEN s.settings->'mailbox_ids' ELSE '[]'::jsonb END)
           )
           OR rm.id::text IN (
             SELECT jsonb_array_elements_text(
               CASE WHEN jsonb_typeof(s.settings->'mailbox_ids') = 'array' THEN s.settings->'mailbox_ids' ELSE '[]'::jsonb END)
           )
      )
      THEN 'No ready mailbox'
    END,
    s.created_at,
    s.updated_at
  FROM seq s
  LEFT JOIN seq_stats ss ON ss.sequence_id = s.id
  LEFT JOIN seq_replied_7d sr ON sr.sequence_id = s.id

  UNION ALL

  SELECT
    'workflow'::text,
    w.id,
    w.name,
    CASE w.status WHEN 'live' THEN 'live' WHEN 'paused' THEN 'paused' ELSE 'draft' END,
    w.status,
    ARRAY[CASE w.trigger_type
            WHEN 'list_member_added' THEN 'segment'
            WHEN 'webhook' THEN 'webhook'
            WHEN 'signal' THEN 'signal'
            WHEN 'comment_keyword' THEN 'inbox'
            ELSE 'hand'
          END],
    ARRAY(
      SELECT n->>'type'
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(w.graph->'nodes') = 'array' THEN w.graph->'nodes' ELSE '[]'::jsonb END) WITH ORDINALITY AS x(n, ord)
      WHERE COALESCE(n->>'type', '') NOT IN ('', 'trigger')
      ORDER BY x.ord
      LIMIT 8
    ),
    '{}'::text[],
    COALESCE(ws.in_it, 0),
    COALESCE(ws.total, 0),
    NULL::bigint,
    NULL::bigint,
    CASE WHEN w.status = 'live' AND COALESCE(ws.failed_7d, 0) > 0
         THEN ws.failed_7d || ' failed run' || CASE WHEN ws.failed_7d = 1 THEN '' ELSE 's' END || ' this week'
    END,
    w.created_at,
    w.updated_at
  FROM wf w
  LEFT JOIN wf_stats ws ON ws.workflow_id = w.id;
END;
$$;

ALTER FUNCTION "public"."list_automations"("p_organization_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."list_rows_count_del"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  UPDATE public.lead_lists l SET lead_count = GREATEST(0, COALESCE(l.lead_count, 0) - o.c), updated_at = now()
    FROM (SELECT list_id, count(*)::int AS c FROM old_rows GROUP BY list_id) o
   WHERE l.id = o.list_id;
  RETURN NULL;
END $$;

ALTER FUNCTION "public"."list_rows_count_del"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."list_rows_count_ins"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  UPDATE public.lead_lists l SET lead_count = COALESCE(l.lead_count, 0) + n.c, updated_at = now()
    FROM (SELECT list_id, count(*)::int AS c FROM new_rows GROUP BY list_id) n
   WHERE l.id = n.list_id;
  RETURN NULL;
END $$;

ALTER FUNCTION "public"."list_rows_count_ins"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."list_rows_filter_sql"("p_filter" "jsonb") RETURNS "text"
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $_$
DECLARE
  parts text[] := ARRAY[]::text[];
  f jsonb;
  k text;
  op text;
  v text;
  term text;
  num_val numeric;
BEGIN
  IF p_filter IS NULL THEN RETURN 'true'; END IF;
  term := btrim(regexp_replace(coalesce(p_filter->>'search', ''), '[%,()*]', ' ', 'g'));
  IF term <> '' THEN
    parts := array_append(parts, format(
      '(data->>''full_name'' ILIKE %1$L OR data->>''title'' ILIKE %1$L OR data->>''company_name'' ILIKE %1$L OR data->>''company_url'' ILIKE %1$L)',
      '%' || term || '%'));
  END IF;

  FOR f IN SELECT value FROM jsonb_array_elements(coalesce(p_filter->'filters', '[]'::jsonb)) LOOP
    k := f->>'key';
    op := f->>'op';
    v := regexp_replace(coalesce(f->>'value', ''), '^\s+|\s+$', '', 'g');
    IF k IS NULL OR k !~ '^[a-z0-9_]+$' THEN
      RAISE EXCEPTION 'Invalid filter column: %', k USING ERRCODE = '22023';
    END IF;

    IF op = 'empty' THEN
      parts := array_append(parts, format('nullif(data->>%L, '''') IS NULL', k));
    ELSIF op = 'not_empty' THEN
      parts := array_append(parts, format('nullif(data->>%L, '''') IS NOT NULL', k));
    ELSIF op = 'equals' AND v <> '' THEN
      parts := array_append(parts, format('(data->>%L) = %L', k, v));
    ELSIF op = 'not_equals' AND v <> '' THEN
      parts := array_append(parts, format('coalesce(data->>%L, '''') <> %L', k, v));
    ELSIF op = 'contains' AND v <> '' THEN
      v := replace(replace(replace(v, chr(92), chr(92) || chr(92)), '%', chr(92) || '%'), '_', chr(92) || '_');
      parts := array_append(parts, format('(data->>%L) ILIKE %L', k, '%' || v || '%'));
    ELSIF op = 'not_contains' AND v <> '' THEN
      v := replace(replace(replace(v, chr(92), chr(92) || chr(92)), '%', chr(92) || '%'), '_', chr(92) || '_');
      parts := array_append(parts, format('coalesce(data->>%L, '''') NOT ILIKE %L', k, '%' || v || '%'));
    ELSIF op IN ('lt', 'lte', 'gt', 'gte') AND v ~ '^-?[0-9]+(\.[0-9]+)?$' THEN
      num_val := v::numeric;
      parts := array_append(parts, format(
        '((data->>%1$L) ~ ''^-?[0-9]+(\.[0-9]+)?$'' AND (data->>%1$L)::numeric %2$s %3$s)',
        k,
        CASE op WHEN 'lt' THEN '<' WHEN 'lte' THEN '<=' WHEN 'gt' THEN '>' ELSE '>=' END,
        num_val::text
      ));
    ELSIF op = 'boolean' THEN
      IF v = 'true' THEN
        parts := array_append(parts, format('(data->>%L) IN (''true'', ''1'')', k));
      ELSIF v = 'false' THEN
        parts := array_append(parts, format('(data->>%L) NOT IN (''true'', ''1'', '''')', k));
      ELSE
        RAISE EXCEPTION 'Invalid checkbox filter value' USING ERRCODE = '22023';
      END IF;
    ELSIF op = 'new' THEN
      parts := array_append(parts, format('(cell_meta->%L->>''new'') = ''true''', k));
    END IF;
  END LOOP;
  RETURN coalesce(nullif(array_to_string(parts, ' AND '), ''), 'true');
END;
$_$;

ALTER FUNCTION "public"."list_rows_filter_sql"("p_filter" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."lookup_table_action_rows"("p_organization_id" "uuid", "p_source_list_id" "uuid", "p_target_list_id" "uuid", "p_target_key" "text", "p_match" "jsonb", "p_mode" "text", "p_result_key" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_count bigint;
  v_bytes bigint;
  v_value jsonb;
BEGIN
  IF p_source_list_id = p_target_list_id OR 2 <> (
    SELECT count(*) FROM public.lead_lists l
    WHERE l.id IN (p_source_list_id, p_target_list_id) AND l.organization_id = p_organization_id
      AND l.source_type = 'table' AND l.status IS DISTINCT FROM 'archived'
  ) THEN
    RAISE EXCEPTION 'Choose another table in this workspace.' USING ERRCODE = '22023';
  END IF;
  IF p_mode IS NULL OR p_mode NOT IN ('one', 'all', 'count')
    OR p_match IS NULL OR jsonb_typeof(p_match) NOT IN ('string', 'number', 'boolean')
    OR p_target_key IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.list_columns c WHERE c.list_id = p_target_list_id
        AND c.organization_id = p_organization_id AND c.key = p_target_key
    ) OR (p_result_key IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.list_columns c WHERE c.list_id = p_target_list_id
        AND c.organization_id = p_organization_id AND c.key = p_result_key
    )) THEN
    RAISE EXCEPTION 'The lookup needs a scalar value and existing destination columns.' USING ERRCODE = '22023';
  END IF;

  IF p_mode = 'count' THEN
    SELECT count(*) INTO v_count FROM public.list_rows r
     WHERE r.list_id = p_target_list_id AND r.organization_id = p_organization_id
       AND r.data @> jsonb_build_object(p_target_key, p_match) AND r.data->p_target_key = p_match;
    RETURN jsonb_build_object('value', v_count, 'matches', v_count);
  END IF;

  WITH matches AS (
    SELECT r.id, CASE WHEN p_result_key IS NULL THEN r.data ELSE r.data->p_result_key END AS value
    FROM public.list_rows r
    WHERE r.list_id = p_target_list_id AND r.organization_id = p_organization_id
      AND r.data @> jsonb_build_object(p_target_key, p_match) AND r.data->p_target_key = p_match
    ORDER BY r.id LIMIT (CASE WHEN p_mode = 'one' THEN 1 ELSE 101 END)
  ), sized AS (
    SELECT id, value, sum(coalesce(octet_length(value::text), 4) + 2) OVER (ORDER BY id) AS total_bytes
    FROM matches
  )
  SELECT count(*), max(total_bytes), jsonb_agg(value ORDER BY id) FILTER (WHERE total_bytes <= 256000)
    INTO v_count, v_bytes, v_value FROM sized;
  IF v_count > 100 OR v_bytes > 256000 THEN
    RAISE EXCEPTION 'The lookup result is too large. Return one row, one field, or a count.' USING ERRCODE = '22023';
  END IF;
  IF p_mode = 'one' THEN v_value := v_value->0; END IF;
  IF p_mode = 'all' THEN v_value := coalesce(v_value, '[]'::jsonb); END IF;
  RETURN jsonb_build_object('value', v_value, 'matches', v_count);
END;
$$;

ALTER FUNCTION "public"."lookup_table_action_rows"("p_organization_id" "uuid", "p_source_list_id" "uuid", "p_target_list_id" "uuid", "p_target_key" "text", "p_match" "jsonb", "p_mode" "text", "p_result_key" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."manage_table_outreach_route"("p_org" "uuid", "p_list" "uuid", "p_user" "uuid", "p_action" "text", "p_body" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $_$
DECLARE
  tbl record; col record; f jsonb; filters jsonb; mapping jsonb; dest jsonb;
  kind text; target uuid; route_name text; identity_key text; field_key text; step_type text; route_key text;
  ceiling bigint; matches bigint; position_value integer; route_id uuid; workflow_id uuid; graph jsonb; run_id uuid;
BEGIN
  SELECT id, name INTO tbl FROM public.lead_lists WHERE id=p_list AND organization_id=p_org
    AND source_type='table' AND status IS DISTINCT FROM 'archived';
  IF NOT FOUND THEN RAISE EXCEPTION 'Table not found'; END IF;
  IF p_action IS NULL OR p_action NOT IN ('preview','create','pause','resume','review','backfill') THEN RAISE EXCEPTION 'Unknown route action'; END IF;
  IF p_action IN ('create','pause','resume','backfill') THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('table-outreach:' || p_list::text,0));
  END IF;
  IF p_action IN ('pause','resume','review','backfill') THEN
    SELECT id,key,config INTO col FROM public.list_columns WHERE id=(p_body->>'column_id')::uuid
      AND list_id=p_list AND organization_id=p_org AND config ? 'outreach_route' FOR NO KEY UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Route not found'; END IF;
    IF p_action = 'pause' THEN
      UPDATE public.list_columns SET config=jsonb_set(config,'{auto_run}','false') WHERE id=col.id;
      UPDATE public.list_column_runs SET status='cancelled',finished_at=now(),
        locked_until=NULL,updated_at=now() WHERE column_id=col.id AND status IN ('queued','running');
      RETURN '{}'::jsonb;
    END IF;
    route_key := col.key;
    kind := col.config->'outreach_route'->>'kind';
    target := (col.config->'outreach_route'->>'destination_id')::uuid;
    ceiling := (col.config->'outreach_route'->>'cutoff')::bigint;
    filters := col.config->'run_if'->'filters';
    mapping := col.config->'mapping';
  ELSE
    kind := p_body->>'kind';
    target := (p_body->>'destination_id')::uuid;
    route_name := btrim(coalesce(p_body->>'name',''));
    IF length(route_name) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Enter a route name'; END IF;
    IF target IS NULL THEN RAISE EXCEPTION 'Pick a destination'; END IF;
    mapping := p_body->'mapping';
    IF jsonb_typeof(mapping) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(mapping)) > 13 THEN
      RAISE EXCEPTION 'Choose the contact columns';
    END IF;
    field_key := CASE WHEN kind='sequence' THEN 'primary_email' ELSE 'primary_linkedin_url' END;
    identity_key := mapping->>field_key;
    IF identity_key IS NULL THEN RAISE EXCEPTION 'Choose the required contact column'; END IF;
    IF EXISTS(SELECT 1 FROM jsonb_each_text(mapping) m(field,key)
      WHERE m.field NOT IN ('primary_email','primary_linkedin_url','full_name','first_name','last_name','job_title','company','company_website','primary_phone','city','state','country','instagram_url')
        OR m.key IS NULL OR NOT EXISTS(SELECT 1 FROM public.list_columns lc WHERE lc.list_id=p_list AND lc.organization_id=p_org
          AND lc.key=m.key AND NOT (coalesce(lc.config,'{}'::jsonb) ? 'outreach_route'))) THEN
      RAISE EXCEPTION 'A mapped column no longer exists';
    END IF;
    filters := coalesce(p_body->'conditions','[]'::jsonb);
    IF jsonb_typeof(filters) IS DISTINCT FROM 'array' OR jsonb_array_length(filters)>12 THEN
      RAISE EXCEPTION 'Use up to 12 conditions';
    END IF;
    FOR f IN SELECT value FROM jsonb_array_elements(filters) LOOP
      IF coalesce(f->>'op','') NOT IN ('not_empty','empty','equals','contains','gte','lte')
        OR (f->>'op' IN ('equals','contains') AND (length(btrim(coalesce(f->>'value',''))) NOT BETWEEN 1 AND 200))
        OR (f->>'op' IN ('gte','lte') AND btrim(coalesce(f->>'value','')) !~ '^-?[0-9]{1,14}([.][0-9]{1,10})?$')
        OR NOT EXISTS(SELECT 1 FROM public.list_columns lc WHERE lc.list_id=p_list AND lc.organization_id=p_org AND lc.key=f->>'key'
          AND NOT (coalesce(lc.config,'{}'::jsonb) ? 'outreach_route')) THEN
        RAISE EXCEPTION 'Complete every condition with an existing column';
      END IF;
    END LOOP;
    filters := filters || jsonb_build_array(jsonb_build_object('key',identity_key,'op','not_empty'));
    SELECT coalesce(max(id),0) INTO ceiling FROM public.list_rows WHERE list_id=p_list AND organization_id=p_org;
  END IF;

  dest := public.table_outreach_destination(p_org,p_list,kind,target);
  IF p_action IN ('create','resume','backfill') AND (dest->>'blocked_reason' IS NOT NULL) THEN
    RAISE EXCEPTION '%', dest->>'blocked_reason';
  END IF;
  IF p_action = 'resume' THEN
    UPDATE public.list_columns SET config=jsonb_set(config,'{auto_run}','true') WHERE id=col.id;
    RETURN '{}'::jsonb;
  END IF;

  IF p_action IN ('preview','review','backfill') THEN
    EXECUTE format('SELECT count(*) FROM public.list_rows
      WHERE list_id=$1 AND organization_id=$2 AND id<=$3 AND ($4 IS NULL OR cell_meta->($4::text) IS NULL) AND %s',
      public.table_outreach_where(kind,mapping,filters))
      INTO matches USING p_list,p_org,ceiling,route_key;
    IF p_action <> 'backfill' THEN
      RETURN dest || jsonb_build_object('matches',matches,'cutoff',ceiling);
    END IF;
    IF matches = 0 OR matches IS DISTINCT FROM (p_body->>'expected_count')::bigint THEN
      RAISE EXCEPTION 'The matching rows changed. Refresh the preview before enrolling.';
    END IF;
    IF NOT coalesce((col.config->>'auto_run')::boolean,false) THEN RAISE EXCEPTION 'Resume the route before enrolling existing rows'; END IF;
    IF EXISTS (SELECT 1 FROM public.list_column_runs WHERE column_id=col.id AND status IN ('queued','running')) THEN
      RAISE EXCEPTION 'This route is already running. Review again when it finishes.';
    END IF;
    INSERT INTO public.list_column_runs(organization_id,list_id,column_id,scope,cursor,max_row_id,total_estimate,row_limit,engine,created_by,outreach_scope)
      VALUES(p_org,p_list,col.id,'empty',0,ceiling,matches,matches,'api',p_user,'existing') RETURNING id INTO run_id;
    RETURN jsonb_build_object('run_id',run_id,'matches',matches);
  END IF;

  IF EXISTS(SELECT 1 FROM public.list_columns WHERE list_id=p_list AND organization_id=p_org
    AND config->'outreach_route'->>'kind'=kind AND config->'outreach_route'->>'destination_id'=target::text) THEN
    RAISE EXCEPTION 'This Table already has a route to that destination. Manage it under Outreach routing.';
  END IF;
  step_type := CASE WHEN kind='sequence' THEN 'enroll_sequence' ELSE 'enroll_campaign' END;
  graph := jsonb_build_object('nodes',jsonb_build_array(
    jsonb_build_object('id','trigger','type','trigger','label','Matching Table row','config',jsonb_build_object('trigger_type','manual'),'position',jsonb_build_object('x',0,'y',0)),
    jsonb_build_object('id','enroll','type',step_type,'label','Enroll in ' || (dest->>'name'),
      'config',jsonb_build_object(CASE WHEN kind='sequence' THEN 'sequence_id' ELSE 'campaign_id' END,target),
      'position',jsonb_build_object('x',0,'y',150))),
    'edges',jsonb_build_array(jsonb_build_object('id','route','source','trigger','target','enroll')));
  INSERT INTO public.workflows(organization_id,name,description,graph,created_by)
    VALUES(p_org,left(tbl.name || ' → ' || route_name,180),'Managed by Table outreach routing.',graph,p_user) RETURNING id INTO workflow_id;
  INSERT INTO public.workflow_versions(workflow_id,organization_id,version,graph,note,created_by)
    VALUES(workflow_id,p_org,1,graph,'Created by Table outreach routing',p_user);
  UPDATE public.workflows SET status='live',live_version=1 WHERE id=workflow_id;
  SELECT coalesce(max(position),0)+1 INTO position_value FROM public.list_columns WHERE list_id=p_list;
  INSERT INTO public.list_columns(organization_id,list_id,key,name,type,position,width,config)
    VALUES(p_org,p_list,'outreach_' || replace(gen_random_uuid()::text,'-',''),route_name,'enrichment',position_value,230,
      jsonb_build_object('kind','automation','workflow_id',workflow_id,'mapping',mapping,'auto_run',true,'auto_run_from_start',true,
        'run_if',jsonb_build_object('filters',filters),
        'outreach_route',jsonb_build_object('kind',kind,'destination_id',target,'destination_name',dest->>'name','cutoff',ceiling)))
    RETURNING id INTO route_id;
  RETURN jsonb_build_object('column_id',route_id);
END $_$;

ALTER FUNCTION "public"."manage_table_outreach_route"("p_org" "uuid", "p_list" "uuid", "p_user" "uuid", "p_action" "text", "p_body" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."manage_table_webhook"("p_list_id" "uuid", "p_organization_id" "uuid", "p_action" "text", "p_new_secret_hash" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $_$
DECLARE
  setup public.table_webhooks%ROWTYPE;
  secret_created BOOLEAN := false;
BEGIN
  IF p_action NOT IN ('status', 'enable', 'rotate', 'disable') OR p_action IS NULL THEN
    RAISE SQLSTATE 'PT400' USING MESSAGE = 'Unknown webhook action.';
  END IF;

  IF p_action = 'status' THEN
    PERFORM 1 FROM public.lead_lists
      WHERE id = p_list_id AND organization_id = p_organization_id
        AND source_type = 'table' AND status = 'active';
  ELSE
    -- Mutations and deliveries lock the same list row in the same order.
    PERFORM 1 FROM public.lead_lists
      WHERE id = p_list_id AND organization_id = p_organization_id
        AND source_type = 'table' AND status = 'active'
      FOR NO KEY UPDATE;
  END IF;
  IF NOT FOUND THEN
    RAISE SQLSTATE 'PT404' USING MESSAGE = 'Table not found.';
  END IF;

  SELECT * INTO setup FROM public.table_webhooks WHERE list_id = p_list_id;
  IF p_action = 'disable' THEN
    UPDATE public.table_webhooks SET secret_hash = NULL
      WHERE list_id = p_list_id RETURNING * INTO setup;
  ELSIF p_action = 'rotate' OR (p_action = 'enable' AND setup.secret_hash IS NULL) THEN
    IF p_action = 'rotate' AND setup.secret_hash IS NULL THEN
      RAISE SQLSTATE 'PT409' USING MESSAGE = 'Enable the webhook before rotating its secret.';
    END IF;
    IF p_new_secret_hash IS NULL OR p_new_secret_hash !~ '^[0-9a-f]{64}$' THEN
      RAISE SQLSTATE 'PT400' USING MESSAGE = 'Invalid new secret.';
    END IF;
    INSERT INTO public.table_webhooks (list_id, secret_hash)
      VALUES (p_list_id, p_new_secret_hash)
      ON CONFLICT (list_id) DO UPDATE SET secret_hash = excluded.secret_hash
      RETURNING * INTO setup;
    secret_created := true;
  END IF;

  RETURN jsonb_build_object(
    'enabled', setup.secret_hash IS NOT NULL,
    'last_received_at', setup.last_received_at,
    'secret_created', secret_created
  );
END;
$_$;

ALTER FUNCTION "public"."manage_table_webhook"("p_list_id" "uuid", "p_organization_id" "uuid", "p_action" "text", "p_new_secret_hash" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."materialize_gtm_plan"("p_org" "uuid", "p_key" "text", "p_plan" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_id uuid; v_motion jsonb; v_key text; v_kind text; v_name text; v_list uuid; v_seq uuid; v_wf uuid; v_bp uuid;
  v_artifacts jsonb := '{}'::jsonb; v_graph jsonb; v_item jsonb;
begin
  -- service_role can provision the newly created tenant; an authenticated owner/admin
  -- can build for their authorized active tenant. No cross-tenant native IDs accepted.
  if coalesce(auth.role(),'') <> 'service_role'
    and not coalesce(public.check_org_membership(p_org,array['owner','admin']::text[]),false)
    then raise exception 'Workspace access denied' using errcode='42501'; end if;
  if p_key is null or length(p_key) not between 1 and 180 or jsonb_typeof(p_plan) is distinct from 'object'
    or p_plan->>'version' is distinct from '1' or length(p_plan::text)>30000
    or jsonb_typeof(p_plan->'campaigns') is distinct from 'array'
    then raise exception 'Invalid GTM plan'; end if;
  if jsonb_array_length(p_plan->'campaigns') not between 2 and 4
    or coalesce(p_plan->>'target','') !~ '^[0-9]{1,3}$'
    or (p_plan->>'target')::int not between 1 and 200
    then raise exception 'Invalid campaign count or target'; end if;
  insert into public.gtm_campaign_plans(organization_id,plan_key,plan)
  values (p_org,p_key,p_plan) on conflict (organization_id,plan_key) do nothing returning id into v_id;
  if v_id is null then
    select id into v_id from public.gtm_campaign_plans where organization_id=p_org and plan_key=p_key;
    return v_id;
  end if;
  for v_motion in select value from jsonb_array_elements(p_plan->'campaigns') loop
    v_key := v_motion->>'key'; v_kind := v_motion->>'kind'; v_name := left('GTM · ' || coalesce(v_motion->>'title',''), 150);
    if v_key is null or v_key not in ('signal','evaluation','intent','activation') or v_artifacts ? v_key
      or v_kind is null or v_kind not in ('outbound','inbound','activation')
      or (v_key in ('signal','evaluation') and v_kind <> 'outbound')
      or (v_key='intent' and v_kind <> 'inbound') or (v_key='activation' and v_kind <> 'activation')
      or length(v_name)<8 then raise exception 'Invalid motion'; end if;
    if v_kind='outbound' then
      insert into public.lead_lists(organization_id,name,description,source_type,source_config,status,lead_count)
      values(p_org,v_name||' · Reviewed buyers',left(coalesce(v_motion->>'qualification',''),2000),'manual',
        jsonb_build_object('built_by','gtm_plan','gtm_plan_id',v_id,'campaign_key',v_key,'source_rule',v_motion->>'source','trigger_rule',v_motion->>'trigger','review_required',true),'active',0)
      returning id into v_list;
      insert into public.email_sequences(organization_id,name,status,source_type,lead_list_id,auto_enroll_new_members,steps)
      values(p_org,v_name,'draft','manual',v_list,false,jsonb_build_array(
        jsonb_build_object('step',1,'channel','email','delay_days',0,'subject',left(coalesce(v_motion->>'subject','your acquisition plan'),100),'body',left(coalesce(v_motion->>'opening',''),1000)),
        jsonb_build_object('step',2,'channel','email','delay_days',2,'subject','worth exploring?','body',left(coalesce(v_motion->>'followup',''),1000)),
        jsonb_build_object('step',3,'channel','email','delay_days',5,'subject','should I close this?','body','No problem if this is not a priority. I will leave it here.')))
      returning id into v_seq;
      -- Only the explicitly reviewed list can be connected. No discovery/enrichment
      -- runs from this draft and nothing is enrolled until a user configures/activates it.
      v_graph := jsonb_build_object('built_by','gtm_plan','gtm_plan_id',v_id,'campaign_key',v_key,
        'nodes',jsonb_build_array(
          jsonb_build_object('id','trigger','type','trigger','label','Reviewed buyer added','config',jsonb_build_object('trigger_type','list_member_added','list_id',v_list),'position',jsonb_build_object('x',0,'y',0)),
          jsonb_build_object('id','seq','type','enroll_sequence','label','Enroll reviewed buyer','config',jsonb_build_object('sequence_id',v_seq),'position',jsonb_build_object('x',0,'y',150))),
        'edges',jsonb_build_array(jsonb_build_object('id','e1','source','trigger','target','seq')));
      insert into public.workflows(organization_id,name,description,graph,status,trigger_type)
      values(p_org,v_name,left(coalesce(v_motion->>'readiness',''),2000),v_graph,'draft','list_member_added') returning id into v_wf;
      v_item := jsonb_build_object('state','draft','list_id',v_list,'sequence_id',v_seq,'workflow_id',v_wf,'next','Configure a current signal source; review eligible buyers, copy, sender and suppression before launch.');
    elsif v_kind='inbound' then
      insert into public.blueprints(organization_id,name,description,is_active,pipeline,master_prompt,image_prompt,structure,model_config,tags)
      values(p_org,v_name,left(coalesce(v_motion->>'offer',''),2000),false,'social_media_post',
      'Create a useful, truthful LinkedIn post answering a real buyer question about the offer: '||left(coalesce(v_motion->>'offer',''),1000)||'. Topic: {{topic}}. Use only verified proof and facts; invite a relevant resource request; never invent metrics.',
      'A clean, distinctive business visual explaining {{topic}} with concise text only.',
      '{"slots":[{"key":"topic","type":"text","label":"Buyer question","required":true}]}'::jsonb,
      '{"text_llm":{"provider":"openrouter","model_id":"anthropic/claude-sonnet-4.5","parameters":{"temperature":0.7,"max_tokens":4096}},"image_generator":{"provider":"openrouter","model_id":"openai/gpt-5-image","parameters":{"aspect_ratio":"1:1"}}}'::jsonb,
      array['gtm_plan','linkedin','draft'])
      returning id into v_bp;
      v_item := jsonb_build_object('state','draft','blueprint_id',v_bp,'next','Verify the owned resource, connect the account and configure the keyword trigger. No content published.');
    else
      v_item := jsonb_build_object('state','needs_setup','next','Review existing account lifecycle automation and consent before connecting it. No duplicate recovery sequence created.');
    end if;
    v_artifacts := v_artifacts || jsonb_build_object(v_key,v_item);
  end loop;
  update public.gtm_campaign_plans set artifacts=v_artifacts where id=v_id and organization_id=p_org;
  return v_id;
end;
$_$;

ALTER FUNCTION "public"."materialize_gtm_plan"("p_org" "uuid", "p_key" "text", "p_plan" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."merge_provisioning_build_state"("p_job_id" "uuid", "p_patch" "jsonb") RETURNS "void"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  UPDATE public.provisioning_jobs
     SET build_state = COALESCE(build_state, '{}'::jsonb) || COALESCE(p_patch, '{}'::jsonb)
   WHERE id = p_job_id;
$$;

ALTER FUNCTION "public"."merge_provisioning_build_state"("p_job_id" "uuid", "p_patch" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."native_signal_presentation"("p_company_name" "text", "p_event_type" "text", "p_payload" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $_$
DECLARE
  v_roles jsonb := CASE WHEN jsonb_typeof(p_payload->'roles') = 'array'
    THEN p_payload->'roles' ELSE '[]'::jsonb END;
  v_role_titles text[];
  v_locations text[];
  v_new_count integer;
  v_total_count integer;
  v_title text;
  v_detail text;
  v_role_summary text;
  v_amount_usd numeric;
  v_amount_label text;
  v_investor_count integer;
BEGIN
  SELECT coalesce(array_agg(DISTINCT nullif(btrim(role->>'title'), ''))
    FILTER (WHERE nullif(btrim(role->>'title'), '') IS NOT NULL), '{}')
  INTO v_role_titles FROM jsonb_array_elements(v_roles) role;
  SELECT coalesce(array_agg(DISTINCT nullif(btrim(role->>'location'), ''))
    FILTER (WHERE nullif(btrim(role->>'location'), '') IS NOT NULL), '{}')
  INTO v_locations FROM jsonb_array_elements(v_roles) role;

  IF coalesce(p_payload->>'new_role_count', '') ~ '^\d+$' THEN
    v_new_count := (p_payload->>'new_role_count')::integer;
  ELSE
    v_new_count := jsonb_array_length(v_roles);
  END IF;
  IF coalesce(p_payload->>'total_open_roles', '') ~ '^\d+$' THEN
    v_total_count := (p_payload->>'total_open_roles')::integer;
  END IF;

  IF nullif(btrim(p_payload->>'headline'), '') IS NOT NULL
     AND nullif(btrim(p_payload->>'summary'), '') IS NOT NULL THEN
    v_title := btrim(p_payload->>'headline');
    v_detail := btrim(p_payload->>'summary');
  ELSIF p_event_type = 'hiring' OR (p_event_type = 'growth' AND jsonb_array_length(v_roles) > 0) THEN
    v_title := format('%s opened %s new %s%s', p_company_name, v_new_count,
      CASE WHEN p_event_type = 'growth' THEN 'GTM ' ELSE '' END,
      CASE WHEN v_new_count = 1 THEN 'role' ELSE 'roles' END);
    SELECT string_agg(
      CASE WHEN nullif(btrim(role->>'location'), '') IS NOT NULL
        THEN format('%s (%s)', btrim(role->>'title'), btrim(role->>'location'))
        ELSE btrim(role->>'title') END,
      '; ' ORDER BY ordinality
    ) INTO v_role_summary
    FROM jsonb_array_elements(v_roles) WITH ORDINALITY AS item(role, ordinality)
    WHERE nullif(btrim(role->>'title'), '') IS NOT NULL
      AND ordinality <= 3;
    v_detail := v_title || '.'
      || CASE WHEN v_role_summary IS NOT NULL THEN ' Roles: ' || v_role_summary || '.' ELSE '' END
      || CASE WHEN v_total_count IS NOT NULL THEN format(' %s total open roles.', v_total_count) ELSE '' END;
  ELSIF p_event_type = 'funding' THEN
    IF coalesce(p_payload->>'total_amount_sold', '') ~ '^\d+(\.\d+)?$' THEN
      v_amount_usd := (p_payload->>'total_amount_sold')::numeric;
    ELSIF coalesce(p_payload->>'amount_usd', '') ~ '^\d+(\.\d+)?$' THEN
      v_amount_usd := (p_payload->>'amount_usd')::numeric;
    ELSIF coalesce(p_payload->>'total_offering_amount', '') ~ '^\d+(\.\d+)?$' THEN
      v_amount_usd := (p_payload->>'total_offering_amount')::numeric;
    END IF;
    IF v_amount_usd IS NOT NULL THEN
      v_amount_label := CASE
        WHEN v_amount_usd >= 1000000000 THEN '$' || trim(to_char(v_amount_usd / 1000000000, 'FM999999990.0')) || 'B'
        WHEN v_amount_usd >= 1000000 THEN '$' || trim(to_char(v_amount_usd / 1000000, 'FM999999990.0')) || 'M'
        WHEN v_amount_usd >= 1000 THEN '$' || trim(to_char(v_amount_usd / 1000, 'FM999999990.0')) || 'K'
        ELSE '$' || trim(to_char(v_amount_usd, 'FM999999990')) END;
      v_amount_label := replace(v_amount_label, '.0B', 'B');
      v_amount_label := replace(v_amount_label, '.0M', 'M');
      v_amount_label := replace(v_amount_label, '.0K', 'K');
    END IF;
    IF coalesce(p_payload->>'investor_count', '') ~ '^\d+$' THEN
      v_investor_count := (p_payload->>'investor_count')::integer;
    END IF;
    v_title := CASE WHEN v_amount_label IS NOT NULL
      THEN format('%s disclosed %s in funding', p_company_name, v_amount_label)
      ELSE format('%s disclosed a funding event', p_company_name) END;
    v_detail := v_title || '.'
      || CASE WHEN nullif(btrim(p_payload->>'form_type'), '') IS NOT NULL
        THEN format(' %s filing.', btrim(p_payload->>'form_type')) ELSE '' END
      || CASE WHEN v_investor_count IS NOT NULL
        THEN format(' %s reported %s.', v_investor_count,
          CASE WHEN v_investor_count = 1 THEN 'investor' ELSE 'investors' END) ELSE '' END;
  ELSE
    v_title := coalesce(nullif(btrim(p_payload->>'headline'), ''),
      nullif(btrim(p_payload->>'title'), ''),
      p_company_name || ': ' || replace(p_event_type, '_', ' '));
    v_detail := coalesce(nullif(btrim(p_payload->>'summary'), ''),
      nullif(btrim(p_payload->>'detail'), ''), v_title);
  END IF;

  RETURN jsonb_strip_nulls(jsonb_build_object(
    'title', v_title,
    'detail', v_detail,
    'why_it_matters', coalesce(nullif(btrim(p_payload->>'why_it_matters'), ''),
      CASE
        WHEN p_event_type = 'growth' THEN 'They are hiring for go-to-market right now: new sales, marketing and growth hires need pipeline, tools and outbound support in their first 90 days.'
        WHEN p_event_type = 'hiring' THEN 'Active hiring indicates budget, growth, and near-term operational needs.'
        WHEN p_event_type = 'funding' THEN 'Fresh financing signals available budget and a near-term window for new vendors and growth initiatives.'
      END),
    'amount_label', v_amount_label,
    'amount_usd', v_amount_usd,
    'details', p_payload || jsonb_strip_nulls(jsonb_build_object(
      'new_role_count', CASE WHEN p_event_type IN ('hiring', 'growth') THEN v_new_count END,
      'total_open_roles', CASE WHEN p_event_type IN ('hiring', 'growth') THEN v_total_count END,
      'role_titles', CASE WHEN p_event_type IN ('hiring', 'growth') THEN to_jsonb(v_role_titles) END,
      'locations', CASE WHEN p_event_type IN ('hiring', 'growth') THEN to_jsonb(v_locations) END,
      'amount_label', CASE WHEN p_event_type = 'funding' THEN v_amount_label END,
      'amount_usd', CASE WHEN p_event_type = 'funding' THEN v_amount_usd END
    ))
  ));
END;
$_$;

CREATE OR REPLACE FUNCTION "public"."next_creative_number"("p_org" "uuid", "p_scope" "text") RETURNS integer
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  INSERT INTO public.creative_counters (organization_id, scope, n) VALUES (p_org, p_scope, 1)
  ON CONFLICT (organization_id, scope) DO UPDATE SET n = creative_counters.n + 1
  RETURNING n;
$$;

ALTER FUNCTION "public"."next_creative_number"("p_org" "uuid", "p_scope" "text") OWNER TO "postgres";

ALTER TABLE "public"."content_ideas" ADD COLUMN IF NOT EXISTS creative_brief_id uuid;

ALTER TABLE "public"."content_ideas" ADD COLUMN IF NOT EXISTS creative_concept_id uuid;

CREATE OR REPLACE FUNCTION "public"."next_unused_idea"("p_autopilot_id" "uuid", "p_blueprint_id" "uuid", "p_tag_ids" "uuid"[] DEFAULT NULL::"uuid"[]) RETURNS SETOF "public"."content_ideas"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT i.*
  FROM public.content_ideas i
  JOIN public.autopilots a ON a.id = p_autopilot_id AND a.organization_id = i.organization_id
  WHERE (
      cardinality(coalesce(p_tag_ids, '{}'::uuid[])) = 0
      OR EXISTS (
        SELECT 1 FROM public.idea_tag_assignments x
        WHERE x.idea_id = i.id AND x.tag_id = ANY (p_tag_ids)
      )
    )
    AND (NOT a.only_approved_ideas OR i.guidelines_approved_at IS NOT NULL)
    AND NOT EXISTS (
      SELECT 1 FROM public.autopilot_idea_exclusions ex
      WHERE ex.autopilot_id = p_autopilot_id AND ex.idea_id = i.id
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.content_outputs co
      WHERE co.idea_id = i.id
        AND co.autopilot_id = p_autopilot_id
        AND co.blueprint_id = p_blueprint_id
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.publish_queue q
      WHERE q.autopilot_id = p_autopilot_id
        AND q.status <> 'skipped'
        AND q.publish_content->'slot'->>'idea_id' = i.id::text
        AND q.publish_content->'slot'->>'format_id' = p_blueprint_id::text
    )
  ORDER BY i.created_at ASC
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION "public"."note_domain_probe_skip"("p_domain_id" "uuid", "p_reason" "text") RETURNS boolean
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  IF p_reason NOT IN ('no_probe_seed', 'no_probe_sender') OR p_reason IS NULL THEN
    RAISE EXCEPTION 'Invalid probe skip reason' USING ERRCODE = '22023';
  END IF;
  UPDATE public.email_sending_domains SET
    last_probe_skip_at = now(), last_probe_skip_reason = p_reason,
    next_probe_at = greatest(next_probe_at, now() + interval '2 days')
  WHERE id = p_domain_id;
  RETURN FOUND;
END;
$$;

ALTER FUNCTION "public"."note_domain_probe_skip"("p_domain_id" "uuid", "p_reason" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."original_table_source_import"("p_organization_id" "uuid", "p_list_id" "uuid") RETURNS SETOF "public"."table_import_jobs"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $_$
  SELECT j.* FROM public.table_import_jobs j
  LEFT JOIN public.table_http_import_states s ON s.job_id = j.id
  WHERE j.list_id = p_list_id AND j.organization_id = p_organization_id AND (
    (j.source = 'http_api' AND s.job_id IS NOT NULL AND s.refresh_mode IS NULL)
    OR (j.source ~ '^(quickenrich|getleads|blitzapi)_(people|companies)$'
      AND jsonb_typeof(j.filters) = 'object' AND j.filters <> '{}'::jsonb
      AND j.state->>'source_refresh' IS DISTINCT FROM 'true')
  )
  ORDER BY j.created_at, j.id LIMIT 1
$_$;

ALTER FUNCTION "public"."original_table_source_import"("p_organization_id" "uuid", "p_list_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."phishing_scan_candidates"("p_since" timestamp with time zone, "p_until" timestamp with time zone, "p_after_created" timestamp with time zone DEFAULT NULL::timestamp with time zone, "p_after_id" "uuid" DEFAULT NULL::"uuid", "p_organization_id" "uuid" DEFAULT NULL::"uuid", "p_limit" integer DEFAULT 100) RETURNS TABLE("id" "uuid", "organization_id" "uuid", "conversation_id" "uuid", "contact_id" "uuid", "created_at" timestamp with time zone, "email_from" "text", "email_subject" "text", "content" "text", "metadata" "jsonb", "external_message_id" "text")
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT m.id, m.organization_id, m.conversation_id, m.contact_id, m.created_at,
         m.email_from, m.email_subject, left(m.content, 100000), m.metadata, m.external_message_id
    FROM crm_messages m
   WHERE m.direction = 'inbound'
     AND m.email_from IS NOT NULL
     AND m.created_at >= GREATEST(p_since, COALESCE(p_after_created, p_since))
     AND m.created_at < p_until
     AND (p_after_created IS NULL OR (m.created_at, m.id) > (p_after_created, p_after_id))
     AND (p_organization_id IS NULL OR m.organization_id = p_organization_id)
     AND COALESCE(m.external_message_id, '') !~ '@BBB[0-9]+\.0+\.prod\.'
     AND (
       m.content ~* '(https?://|www\.)'
       OR m.content ~* '[a-z0-9-]{2,}\.(com|net|org|io|co|site|online|xyz|top|click|info|biz|app|dev|page|link|live|shop|store|cloud|pro|me|us|uk|au|ca|it|fr|de|es|nl|be|ch|ie|nz|za|in|br|mx|tv|ms|ly|to|sh|ai|cc|ws|icu|cfd|sbs|buzz|rest|lat|cyou|bond|work|world|today|space|website|digital|email|tech|zip|mov|ru|pl|se|no|dk|fi|pt|jp)\M'
       OR m.content ~* '(compromis|hacked)'
     )
   ORDER BY m.created_at, m.id
   LIMIT LEAST(GREATEST(p_limit, 1), 200);
$$;

ALTER FUNCTION "public"."phishing_scan_candidates"("p_since" timestamp with time zone, "p_until" timestamp with time zone, "p_after_created" timestamp with time zone, "p_after_id" "uuid", "p_organization_id" "uuid", "p_limit" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."postshiba_cluster_send_counts"("p_org_id" "uuid") RETURNS TABLE("emails_per_hour" integer, "emails_per_day" integer, "sent_last_hour" bigint, "sent_last_day" bigint)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  with me as (
    select c.team_id, cc.cluster_id
    from postshiba_connections c
    join postshiba_connection_clusters cc on cc.connection_id = c.id
    where c.organization_id = p_org_id
    union
    select team_id, cluster_id from postshiba_connections where organization_id = p_org_id
  ), caps as (
    select me.cluster_id,
           max(cc.emails_per_hour) as emails_per_hour,
           max(cc.emails_per_day) as emails_per_day
    from me
    join postshiba_connections c on c.team_id = me.team_id
    join postshiba_connection_clusters cc on cc.connection_id = c.id and cc.cluster_id = me.cluster_id
    group by me.cluster_id
  ), orgs as (
    select distinct c.organization_id
    from me
    join postshiba_connections c on c.team_id = me.team_id
    join postshiba_connection_clusters cc on cc.connection_id = c.id and cc.cluster_id = me.cluster_id
  ), sends as (
    select l.created_at
    from email_send_log l
    join orgs o on o.organization_id = l.organization_id
    join email_mailboxes m on m.id = l.mailbox_id and m.connection_type = 'postshiba'
    where l.created_at >= now() - interval '24 hours'
      and l.status in ('sending', 'sent', 'delivered', 'opened', 'clicked', 'replied', 'bounced', 'blocked', 'spam')
  )
  select (select sum(emails_per_hour)::integer from caps),
         (select sum(emails_per_day)::integer from caps),
         (select count(*) from sends where created_at >= now() - interval '1 hour'),
         (select count(*) from sends)
  where exists (select 1 from me);
$$;

CREATE OR REPLACE FUNCTION "public"."postshiba_rebalance_cluster"("p_team_id" "text", "p_cluster_id" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_budget integer;
  v_room bigint;
  v_domain record;
begin
  select max(cc.emails_per_day) into v_budget
  from postshiba_connection_clusters cc
  join postshiba_connections c on c.id = cc.connection_id
  where c.team_id = p_team_id and cc.cluster_id = p_cluster_id;

  if v_budget is not null and v_budget > 0 then
    select greatest(v_budget - coalesce(sum(d.postshiba_daily_volume), 0), 0) into v_room
    from email_sending_domains d
    join postshiba_connections c on c.id = d.postshiba_connection_id
    where c.team_id = p_team_id and coalesce(d.postshiba_cluster_id, c.cluster_id) = p_cluster_id
      and d.infra_type = 'postshiba' and d.postshiba_volume_mode = 'manual';

    with capacity as (
      select d.id,
             d.postshiba_sender_cap::bigint * (
               select count(*) from email_mailboxes m
               where m.sending_domain_id = d.id
                 and m.connection_type = 'postshiba'
                 and m.status in ('ready', 'active', 'warming')) as capacity
      from email_sending_domains d
      join postshiba_connections c on c.id = d.postshiba_connection_id
      where c.team_id = p_team_id and coalesce(d.postshiba_cluster_id, c.cluster_id) = p_cluster_id
        and d.infra_type = 'postshiba' and d.postshiba_volume_mode = 'auto'
    ), volumes as (
      select id,
             case when sum(capacity) over () <= v_room then capacity
                  else floor(capacity * v_room::numeric / sum(capacity) over ())
             end::integer as volume
      from capacity
    )
    update email_sending_domains d
       set postshiba_daily_volume = v.volume,
           updated_at = now()
      from volumes v
     where d.id = v.id
       and d.postshiba_daily_volume is distinct from v.volume;
  end if;

  for v_domain in
    select d.id
    from email_sending_domains d
    join postshiba_connections c on c.id = d.postshiba_connection_id
    where c.team_id = p_team_id and coalesce(d.postshiba_cluster_id, c.cluster_id) = p_cluster_id
      and d.infra_type = 'postshiba'
  loop
    perform postshiba_rebalance_domain(v_domain.id);
  end loop;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."postshiba_rebalance_for_connection"("p_connection_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_team text;
  v_cluster text;
begin
  select team_id into v_team from postshiba_connections where id = p_connection_id;
  if v_team is null then
    return;
  end if;
  for v_cluster in
    select cluster_id from postshiba_connection_clusters where connection_id = p_connection_id
    union
    select cluster_id from postshiba_connections where id = p_connection_id
  loop
    perform postshiba_rebalance_cluster(v_team, v_cluster);
  end loop;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."postshiba_rebalance_for_domain"("p_domain_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_team text;
  v_cluster text;
begin
  select c.team_id, coalesce(d.postshiba_cluster_id, c.cluster_id) into v_team, v_cluster
  from email_sending_domains d
  join postshiba_connections c on c.id = d.postshiba_connection_id
  where d.id = p_domain_id and d.infra_type = 'postshiba';
  if v_team is not null then
    perform postshiba_rebalance_cluster(v_team, v_cluster);
  else
    perform postshiba_rebalance_domain(p_domain_id);
  end if;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."preview_campaign_start"("p_campaign_id" "uuid", "p_contact_ids" "uuid"[] DEFAULT NULL::"uuid"[], "p_list_id" "uuid" DEFAULT NULL::"uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_org uuid;
  v_lists uuid[];
  v_ids uuid[];
  v_total integer;
  v_sampled boolean := false;
  v_checked integer;
  v_scale numeric;
  v_eligible integer;
  v_reasons jsonb;
BEGIN
  SELECT lc.organization_id,
         COALESCE(NULLIF(lc.lead_list_ids, '{}'::uuid[]),
                  CASE WHEN lc.lead_list_id IS NOT NULL THEN ARRAY[lc.lead_list_id] ELSE '{}'::uuid[] END)
    INTO v_org, v_lists
  FROM public.linkedin_campaigns lc WHERE lc.id = p_campaign_id;
  IF v_org IS NULL THEN
    RAISE EXCEPTION 'Automation not found' USING ERRCODE = 'P0002';
  END IF;
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND public.get_user_org_role(auth.uid(), v_org) IS NULL THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_list_id IS NOT NULL THEN
    SELECT sp.ids, sp.total, sp.sampled INTO v_ids, v_total, v_sampled
    FROM public.automation_segment_people(v_org, p_list_id, 50000) sp;
  ELSE
    IF cardinality(COALESCE(p_contact_ids, '{}'::uuid[])) > 50000 THEN
      RAISE EXCEPTION 'Too many people at once. Save them as a segment, then start the automation on the segment.' USING ERRCODE = '22023';
    END IF;
    v_ids := ARRAY(SELECT DISTINCT u FROM unnest(COALESCE(p_contact_ids, '{}'::uuid[])) u WHERE u IS NOT NULL);
    v_total := cardinality(v_ids);
  END IF;
  WITH r AS (
    SELECT * FROM public.automation_campaign_skip_reasons(
      p_campaign_id, v_ids,
      CASE WHEN p_list_id IS NOT NULL THEN ARRAY(SELECT DISTINCT u FROM unnest(v_lists || p_list_id) u) END)
  )
  SELECT count(*)::integer,
         (count(*) FILTER (WHERE r.reason IS NULL))::integer,
         (SELECT COALESCE(jsonb_object_agg(g.reason, g.n), '{}'::jsonb)
            FROM (SELECT r2.reason, count(*) AS n FROM r r2 WHERE r2.reason IS NOT NULL GROUP BY r2.reason) g)
    INTO v_checked, v_eligible, v_reasons
  FROM r;
  IF v_sampled AND v_checked > 0 THEN
    v_scale := v_total::numeric / v_checked;
    v_eligible := round(v_eligible * v_scale);
    SELECT COALESCE(jsonb_object_agg(k, round((v)::numeric * v_scale)), '{}'::jsonb) INTO v_reasons
    FROM jsonb_each_text(v_reasons) AS e(k, v);
  END IF;
  RETURN jsonb_build_object('total', v_total, 'checked', v_checked, 'estimated', v_sampled, 'eligible', v_eligible, 'reasons', v_reasons);
END;
$$;

ALTER FUNCTION "public"."preview_campaign_start"("p_campaign_id" "uuid", "p_contact_ids" "uuid"[], "p_list_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."promote_queued_email_enrollment_job"("p_sequence_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_id UUID;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('email_enrollment_jobs:' || p_sequence_id::TEXT, 0));
  IF EXISTS (
    SELECT 1 FROM public.email_enrollment_jobs
    WHERE sequence_id = p_sequence_id AND status IN ('pending','snapshotting','running')
  ) THEN
    RETURN NULL;
  END IF;

  SELECT id INTO v_id FROM public.email_enrollment_jobs
  WHERE sequence_id = p_sequence_id AND status = 'queued'
  ORDER BY created_at, id
  LIMIT 1
  FOR UPDATE SKIP LOCKED;
  IF v_id IS NULL THEN RETURN NULL; END IF;

  BEGIN
    UPDATE public.email_enrollment_jobs
    SET status = 'pending', updated_at = NOW()
    WHERE id = v_id AND status = 'queued';
  EXCEPTION WHEN unique_violation THEN
    RETURN NULL;
  END;
  RETURN v_id;
END;
$$;

ALTER FUNCTION "public"."promote_queued_email_enrollment_job"("p_sequence_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."protect_direct_youtube_transfer"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  IF OLD.status = 'publishing'
    AND lower(OLD.platform) = 'youtube' AND OLD.account_id LIKE 'direct:%'
    AND OLD.publish_content->>'videoUrl' LIKE 'youtube-media:%'
    AND current_user IN ('anon', 'authenticated') THEN
    RAISE EXCEPTION 'This YouTube upload has started and cannot be changed';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."protect_direct_youtube_transfer"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."protect_http_import_job_update"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') AND (
    OLD.source = 'http_api' OR NEW.source = 'http_api'
    OR OLD.state->>'source_refresh' = 'true' OR NEW.state->>'source_refresh' = 'true'
  ) AND (
    OLD.status NOT IN ('queued', 'running') OR NEW.status <> 'cancelled'
    OR (to_jsonb(OLD) - ARRAY['status', 'finished_at']) IS DISTINCT FROM (to_jsonb(NEW) - ARRAY['status', 'finished_at'])
  ) THEN
    RAISE EXCEPTION 'Managed import jobs can only be cancelled.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."protect_http_import_job_update"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."queue_linkedin_creative_scan"("p_org" "uuid") RETURNS boolean
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  WITH queued AS (
    UPDATE public.linkedin_creative_scan_settings
    SET next_run_at = now(), last_manual_at = now()
    WHERE organization_id = p_org AND enabled AND next_run_at > now()
      AND (NOT lease_full_scan OR lease_until <= now())
      AND (last_manual_at IS NULL OR last_manual_at <= now() - interval '1 hour')
      AND (last_run_at IS NULL OR last_run_at <= now() - interval '1 hour')
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM queued);
$$;

ALTER FUNCTION "public"."queue_linkedin_creative_scan"("p_org" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."queue_table_source_refresh"("p_organization_id" "uuid", "p_list_id" "uuid", "p_created_by" "uuid" DEFAULT NULL::"uuid", "p_due_only" boolean DEFAULT false) RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_refresh public.table_source_refreshes%ROWTYPE;
  v_state public.table_http_import_states%ROWTYPE;
  v_original public.table_import_jobs%ROWTYPE;
  v_job_id uuid;
  v_identity_key text;
BEGIN
  -- The table lock serializes manual and scheduled refreshes of this source.
  PERFORM 1 FROM public.lead_lists l WHERE l.id = p_list_id AND l.organization_id = p_organization_id
    AND l.source_type = 'table' AND l.status IS DISTINCT FROM 'archived' FOR UPDATE;
  IF NOT FOUND THEN
    IF p_due_only THEN RETURN NULL; END IF;
    RAISE SQLSTATE 'PT404' USING MESSAGE = 'Table not found.';
  END IF;

  SELECT * INTO v_refresh FROM public.table_source_refreshes WHERE list_id = p_list_id;
  IF NOT FOUND THEN
    IF p_due_only THEN RETURN NULL; END IF;
    RAISE SQLSTATE '22023' USING MESSAGE = 'Save your refresh settings and record identity field before refreshing.';
  END IF;
  IF p_due_only AND (v_refresh.next_refresh_at IS NULL OR v_refresh.next_refresh_at > now()) THEN RETURN NULL; END IF;

  SELECT j.id INTO v_job_id FROM public.table_import_jobs j
   WHERE j.list_id = p_list_id AND j.organization_id = p_organization_id AND j.status IN ('queued','running')
   ORDER BY j.created_at DESC, j.id DESC LIMIT 1;
  IF FOUND THEN
    RETURN jsonb_build_object('list_id', p_list_id, 'job_id', v_job_id, 'already_running', true);
  END IF;

  SELECT * INTO v_original FROM public.original_table_source_import(p_organization_id, p_list_id);
  IF v_original.id IS NULL THEN
    RAISE SQLSTATE '22023' USING MESSAGE = 'The original import is unavailable.';
  END IF;
  IF v_original.source <> 'http_api' THEN
    INSERT INTO public.table_import_jobs (organization_id, list_id, source, filters, state, prompt, max_rows, created_by)
    VALUES (p_organization_id, p_list_id, v_original.source, v_original.filters,
      jsonb_build_object('source_refresh', true, 'include_website_markdown',
        coalesce(v_original.state->'include_website_markdown', 'false'::jsonb)),
      v_original.prompt, v_refresh.max_rows, p_created_by)
    RETURNING id INTO v_job_id;
    UPDATE public.table_source_refreshes SET next_refresh_at = now() + public.table_refresh_interval(schedule)
     WHERE list_id = p_list_id;
    RETURN jsonb_build_object('list_id', p_list_id, 'job_id', v_job_id, 'already_running', false);
  END IF;
  SELECT * INTO STRICT v_state FROM public.table_http_import_states WHERE job_id = v_original.id;
  SELECT key INTO v_identity_key FROM public.list_columns
   WHERE list_id = p_list_id AND organization_id = p_organization_id AND config->>'http_import_field' = v_refresh.identity_field
   ORDER BY position, id LIMIT 1;
  IF NOT FOUND THEN
    RAISE SQLSTATE '22023' USING MESSAGE = 'The selected source identity column was deleted. Choose a different field.';
  END IF;

  IF NOT v_refresh.identity_initialized THEN
    -- Existing imports used ordinal deduplication. Reuse the same row for the
    -- same source identity, selecting the first row when the old import had
    -- repeated identities. Leave manual rows and their values alone.
    INSERT INTO public.table_http_refresh_identities (list_id, identity_field_hash, identity_hash, row_id)
    SELECT DISTINCT ON (identity.identity_hash) p_list_id,
      encode(sha256(convert_to(v_refresh.identity_field, 'UTF8')), 'hex'), identity.identity_hash, r.id
    FROM public.list_rows r
    JOIN public.table_import_jobs j ON j.id = r.import_job_id AND j.list_id = r.list_id AND j.organization_id = r.organization_id
    CROSS JOIN LATERAL (VALUES (public.table_http_identity_hash(r.data->v_identity_key))) identity(identity_hash)
    WHERE r.list_id = p_list_id AND r.organization_id = p_organization_id AND j.source = 'http_api'
      AND identity.identity_hash IS NOT NULL
    ORDER BY identity.identity_hash, r.id
    ON CONFLICT DO NOTHING;
  END IF;

  INSERT INTO public.table_import_jobs (organization_id, list_id, source, max_rows, created_by)
  VALUES (p_organization_id, p_list_id, 'http_api', v_refresh.max_rows, p_created_by)
  RETURNING id INTO v_job_id;

  INSERT INTO public.table_http_import_states (job_id, config, selected_fields, refresh_mode, identity_field)
  VALUES (v_job_id, v_state.config, v_state.selected_fields, v_refresh.mode, v_refresh.identity_field);

  UPDATE public.table_source_refreshes SET next_refresh_at = now() + public.table_refresh_interval(schedule), identity_initialized = true
   WHERE list_id = p_list_id;
  RETURN jsonb_build_object('list_id', p_list_id, 'job_id', v_job_id, 'already_running', false);
END;
$$;

ALTER FUNCTION "public"."queue_table_source_refresh"("p_organization_id" "uuid", "p_list_id" "uuid", "p_created_by" "uuid", "p_due_only" boolean) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."read_table_view_rows"("p_list_id" "uuid", "p_search" "text" DEFAULT ''::"text", "p_filters" "jsonb" DEFAULT '[]'::"jsonb", "p_sorts" "jsonb" DEFAULT '[]'::"jsonb", "p_after_id" bigint DEFAULT 0, "p_offset" integer DEFAULT 0, "p_limit" integer DEFAULT 200) RETURNS TABLE("id" bigint, "data" "jsonb", "cell_meta" "jsonb", "contact_id" "uuid", "created_at" timestamp with time zone)
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $_$
DECLARE
  workspace uuid;
  order_fields text[] := ARRAY[]::text[];
  sort_spec jsonb;
  key_name text;
  column_kind text;
  direction text;
BEGIN
  SELECT l.organization_id INTO workspace FROM public.lead_lists l
    WHERE l.id = p_list_id AND l.source_type = 'table' AND l.status IS DISTINCT FROM 'archived';
  IF NOT FOUND THEN RETURN; END IF;
  IF jsonb_typeof(p_filters) IS DISTINCT FROM 'array' OR jsonb_array_length(p_filters) > 100
    OR jsonb_typeof(p_sorts) IS DISTINCT FROM 'array' OR jsonb_array_length(p_sorts) > 5 THEN
    RAISE EXCEPTION 'A view can use up to 100 filters and five sorts.' USING ERRCODE = '22023';
  END IF;
  FOR sort_spec IN SELECT value FROM jsonb_array_elements(p_sorts) LOOP
    key_name := sort_spec->>'key';
    IF key_name IS NULL OR key_name !~ '^[a-z0-9_]{1,80}$' OR coalesce(sort_spec->>'direction', '') NOT IN ('asc','desc') THEN
      RAISE EXCEPTION 'Invalid sort column or direction.' USING ERRCODE = '22023';
    END IF;
    SELECT c.type INTO column_kind FROM public.list_columns c
    WHERE c.list_id = p_list_id AND c.organization_id = workspace AND c.key = key_name;
    IF NOT FOUND THEN CONTINUE; END IF;
    direction := CASE WHEN sort_spec->>'direction' = 'desc' THEN 'DESC' ELSE 'ASC' END;
    IF column_kind = 'number' THEN
      order_fields := array_append(order_fields, format($sort$
        CASE WHEN char_length(r.data->>%1$L) <= 128 AND btrim(r.data->>%1$L) ~
          '^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]{1,3})?$'
          THEN (btrim(r.data->>%1$L))::numeric END %2$s NULLS LAST
      $sort$, key_name, direction));
    ELSIF column_kind = 'boolean' THEN
      order_fields := array_append(order_fields, format($sort$
        CASE
          WHEN lower(btrim(r.data->>%1$L)) IN ('true', 'yes', '1') THEN true
          WHEN lower(btrim(r.data->>%1$L)) IN ('false', 'no', '0') THEN false
          ELSE NULL
        END %2$s NULLS LAST
      $sort$, key_name, direction));
    ELSE
      order_fields := array_append(order_fields, format($sort$
        CASE WHEN char_length(r.data->>%1$L) <= 128 AND btrim(r.data->>%1$L) ~
          '^[+-]?(?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\.[0-9]+)?(?:\s*[-–]\s*(?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\.[0-9]+)?|\+|%%|/[0-9]+)?$'
          THEN replace((regexp_match(btrim(r.data->>%1$L), '^([+-]?(?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\.[0-9]+)?)'))[1], ',', '')::numeric END %2$s NULLS LAST,
        lower(nullif(btrim(r.data->>%1$L), '')) %2$s NULLS LAST
      $sort$, key_name, direction));
    END IF;
  END LOOP;
  order_fields := array_append(order_fields, 'r.id ASC');
  RETURN QUERY EXECUTE format($query$
    SELECT r.id, r.data, r.cell_meta, r.contact_id, r.created_at
    FROM public.list_rows r
    WHERE r.list_id = $1 AND r.organization_id = $2 AND r.id > $3 AND (%s)
    ORDER BY %s OFFSET $4 LIMIT $5
  $query$,
    public.list_rows_filter_sql(jsonb_build_object('search', p_search, 'filters', p_filters)),
    array_to_string(order_fields, ', '))
  USING p_list_id, workspace, greatest(coalesce(p_after_id,0),0), greatest(coalesce(p_offset,0),0),
        least(greatest(coalesce(p_limit,200),1),500);
END;
$_$;

ALTER FUNCTION "public"."read_table_view_rows"("p_list_id" "uuid", "p_search" "text", "p_filters" "jsonb", "p_sorts" "jsonb", "p_after_id" bigint, "p_offset" integer, "p_limit" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."reap_stuck_autopilot_pool_entries"("p_stuck_minutes" integer DEFAULT 60, "p_max_attempts" integer DEFAULT 5) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_produced integer := 0;
  v_released integer := 0;
  v_parked   integer := 0;
begin
  with fixed as (
    update public.autopilot_idea_pools p
    set status      = 'produced',
        produced_at = coalesce(p.produced_at, now()),
        can_recycle = true,
        updated_at  = now()
    from public.content_generation_jobs j
    where p.job_id = j.id
      and p.status = 'in_progress'
      and j.status = 'completed'
    returning 1
  )
  select count(*) into v_produced from fixed;

  with released as (
    update public.autopilot_idea_pools p
    set status        = 'available',
        error_message = null,
        updated_at    = now()
    from (
      select p2.id
      from public.autopilot_idea_pools p2
      left join public.content_generation_jobs j on j.id = p2.job_id
      where p2.status = 'in_progress'
        and coalesce(p2.attempt_count, 0) < p_max_attempts
        and (
          j.id is null
          or j.status = 'failed'
          or (j.status in ('processing', 'queued')
              and j.created_at < now() - make_interval(mins => p_stuck_minutes))
        )
        and (
          p2.slot_group_id is null
          or (p2.updated_at < now() - interval '10 minutes'
              and not exists (
                select 1 from public.publish_queue q
                where q.post_group_id = p2.slot_group_id and q.status = 'open'
              ))
        )
    ) d
    where p.id = d.id
    returning 1
  )
  select count(*) into v_released from released;

  with parked as (
    update public.autopilot_idea_pools p
    set status        = 'failed',
        can_recycle   = false,
        error_message = 'Reaped: backing job dead after ' || coalesce(p.attempt_count, 0) || ' attempts',
        updated_at    = now()
    from (
      select p2.id
      from public.autopilot_idea_pools p2
      left join public.content_generation_jobs j on j.id = p2.job_id
      where p2.status = 'in_progress'
        and coalesce(p2.attempt_count, 0) >= p_max_attempts
        and (
          j.id is null
          or j.status = 'failed'
          or (j.status in ('processing', 'queued')
              and j.created_at < now() - make_interval(mins => p_stuck_minutes))
        )
        and (
          p2.slot_group_id is null
          or (p2.updated_at < now() - interval '10 minutes'
              and not exists (
                select 1 from public.publish_queue q
                where q.post_group_id = p2.slot_group_id and q.status = 'open'
              ))
        )
    ) d
    where p.id = d.id
    returning 1
  )
  select count(*) into v_parked from parked;

  return jsonb_build_object(
    'produced', v_produced,
    'released', v_released,
    'parked',   v_parked,
    'ran_at',   now()
  );
end;
$$;

CREATE OR REPLACE FUNCTION "public"."recompute_sending_domain_warmup_day"("p_domain_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF p_domain_id IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.email_sending_domains d
  SET warmup_day = agg.days
  FROM (
    SELECT count(DISTINCT (s.sent_at AT TIME ZONE 'UTC')::date)::int AS days
    FROM public.email_mailboxes m
    JOIN public.email_warmup_sends s
      ON s.from_mailbox_id = m.id
     AND s.status = 'delivered'
    WHERE m.sending_domain_id = p_domain_id
  ) agg
  WHERE d.id = p_domain_id
    AND d.warmup_day IS DISTINCT FROM agg.days;
END;
$$;

ALTER FUNCTION "public"."recompute_sending_domain_warmup_day"("p_domain_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."recompute_warmup_day"("p_mailbox_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_old_day integer;
  v_new_day integer;
  v_domain_id uuid;
BEGIN
  SELECT warmup_day, sending_domain_id INTO v_old_day, v_domain_id
  FROM public.email_mailboxes
  WHERE id = p_mailbox_id;

  UPDATE public.email_mailboxes m
  SET
    warmup_day = COALESCE(agg.delivered_days, 0),
    warmup_sends_total = COALESCE(agg.sends, 0),
    warmup_delivered_total = COALESCE(agg.delivered, 0),
    warmup_last_send_at = agg.last_send_at
  FROM (
    SELECT
      count(DISTINCT (sent_at AT TIME ZONE 'UTC')::date)
        FILTER (WHERE status = 'delivered')            AS delivered_days,
      count(*) FILTER (WHERE status <> 'failed')       AS sends,
      count(*) FILTER (WHERE status = 'delivered')     AS delivered,
      max(sent_at) FILTER (WHERE status <> 'failed')   AS last_send_at
    FROM public.email_warmup_sends
    WHERE from_mailbox_id = p_mailbox_id
  ) agg
  WHERE m.id = p_mailbox_id
  RETURNING m.warmup_day INTO v_new_day;

  IF v_domain_id IS NOT NULL AND v_new_day IS DISTINCT FROM v_old_day THEN
    PERFORM public.recompute_sending_domain_warmup_day(v_domain_id);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION "public"."record_agent_cells"("p_run" "uuid", "p_processed" integer, "p_found" integer, "p_not_found" integer, "p_errors" integer) RETURNS "public"."list_column_runs"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  r public.list_column_runs;
BEGIN
  UPDATE public.list_column_runs AS run
     SET processed = run.processed + greatest(0, coalesce(p_processed, 0)),
         found = run.found + greatest(0, coalesce(p_found, 0)),
         not_found = run.not_found + greatest(0, coalesce(p_not_found, 0)),
         errors = run.errors + greatest(0, coalesce(p_errors, 0)),
         updated_at = now()
   WHERE id = p_run
  RETURNING * INTO r;
  IF r.id IS NOT NULL AND r.status IN ('queued', 'running') AND r.queued_all AND r.processed >= r.queued THEN
    UPDATE public.list_column_runs
       SET status = 'done', finished_at = now(), locked_until = NULL, updated_at = now()
     WHERE id = p_run
    RETURNING * INTO r;
  END IF;
  RETURN r;
END;
$$;

ALTER FUNCTION "public"."record_agent_cells"("p_run" "uuid", "p_processed" integer, "p_found" integer, "p_not_found" integer, "p_errors" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."recover_stuck_csv_import_jobs"() RETURNS "void"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$ SELECT public.kick_csv_import_queue(); $$;

CREATE OR REPLACE FUNCTION "public"."release_expired_agent_tasks"("p_org" "uuid" DEFAULT NULL::"uuid") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  n integer;
BEGIN
  UPDATE public.agent_tasks
     SET status = 'open',
         attempts = attempts + 1,
         claim_expires_at = NULL
   WHERE status = 'claimed'
     AND claim_expires_at < now()
     AND (p_org IS NULL OR organization_id = p_org);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;

ALTER FUNCTION "public"."release_expired_agent_tasks"("p_org" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."reserve_calendar_youtube_media"("p_org" "uuid", "p_uploader" "uuid", "p_file_name" "text", "p_byte_length" bigint, "p_content_type" "text") RETURNS "public"."calendar_youtube_media"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  media_id uuid := gen_random_uuid();
  capacity bigint;
  reserved_bytes numeric;
  result public.calendar_youtube_media;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('calendar_youtube_media:' || p_org::text, 0));
  SELECT usage.max_workspace_bytes, usage.used_workspace_bytes INTO capacity, reserved_bytes
  FROM public.calendar_youtube_media_usage(p_org) usage;
  IF reserved_bytes + p_byte_length > capacity THEN
    RAISE EXCEPTION 'YouTube source storage is full in this workspace.' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.calendar_youtube_media (id, organization_id, uploader_id, object_key, file_name, byte_length, content_type)
  VALUES (media_id, p_org, p_uploader, 'calendar-youtube/' || p_org || '/' || media_id, p_file_name, p_byte_length, p_content_type)
  RETURNING * INTO result;
  RETURN result;
END;
$$;

ALTER FUNCTION "public"."reserve_calendar_youtube_media"("p_org" "uuid", "p_uploader" "uuid", "p_file_name" "text", "p_byte_length" bigint, "p_content_type" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."resolve_campaign_entry_contact"("p_org" "uuid", "p_account" "uuid", "p_platform_id" "text", "p_name" "text", "p_profile_url" "text", "p_job_title" "text" DEFAULT NULL::"text", "p_avatar" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $_$
DECLARE contact_id uuid; identity_id uuid; linked uuid[];
BEGIN
  IF nullif(trim(p_platform_id),'') IS NULL OR NOT EXISTS(SELECT 1 FROM organizations WHERE id=p_org) THEN RAISE EXCEPTION 'Invalid incoming provider identity'; END IF;
  IF p_account IS NOT NULL AND NOT EXISTS(SELECT 1 FROM unipile_accounts WHERE id=p_account AND organization_id=p_org AND provider='LINKEDIN' AND status='active') THEN RAISE EXCEPTION 'Invalid incoming provider identity'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_org::text || ':linkedin:' || p_platform_id,0));
  SELECT i.contact_id,i.id,i.linked_account_ids INTO contact_id,identity_id,linked FROM crm_contact_identities i WHERE organization_id=p_org AND channel='linkedin' AND platform_user_id=p_platform_id;
  IF contact_id IS NOT NULL THEN
    IF p_account IS NOT NULL THEN
      UPDATE crm_contact_identities SET linked_account_ids=ARRAY(SELECT DISTINCT x FROM unnest(coalesce(linked,'{}'::uuid[]) || ARRAY[p_account]) x),updated_at=now() WHERE id=identity_id;
    END IF;
    RETURN contact_id;
  END IF;
  IF p_profile_url IS NOT NULL THEN
    SELECT c.id INTO contact_id FROM crm_contacts c WHERE organization_id=p_org AND lower(regexp_replace(coalesce(primary_linkedin_url,linkedin_url),'/+$',''))=lower(regexp_replace(p_profile_url,'/+$','')) LIMIT 1;
  END IF;
  IF contact_id IS NULL THEN
    INSERT INTO crm_contacts(organization_id,display_name,first_name,last_name,primary_linkedin_url,linkedin_url,job_title,avatar_url,source,status)
    VALUES(p_org,coalesce(nullif(p_name,''),p_platform_id),
      CASE WHEN nullif(trim(p_name),'') IS NOT NULL AND p_name<>p_platform_id THEN split_part(trim(p_name),' ',1) END,
      CASE WHEN nullif(trim(p_name),'') IS NOT NULL AND p_name<>p_platform_id THEN nullif(trim(substr(trim(p_name),length(split_part(trim(p_name),' ',1))+1)),'') END,
      p_profile_url,p_profile_url,p_job_title,p_avatar,'campaign_trigger','active') RETURNING id INTO contact_id;
  END IF;
  INSERT INTO crm_contact_identities(organization_id,contact_id,channel,platform_user_id,platform_username,linked_account_ids)
    VALUES(p_org,contact_id,'linkedin',p_platform_id,p_name,CASE WHEN p_account IS NULL THEN '{}'::uuid[] ELSE ARRAY[p_account] END);
  RETURN contact_id;
END;
$_$;

CREATE OR REPLACE FUNCTION "public"."route_table_action_rows"("p_organization_id" "uuid", "p_source_list_id" "uuid", "p_source_row_id" bigint, "p_column_id" "uuid", "p_target_list_id" "uuid", "p_mode" "text", "p_target_key" "text", "p_rows" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_row jsonb;
  v_identity text;
  v_occurrences jsonb := '{}'::jsonb;
  v_occurrence integer;
  v_destination_id bigint;
  v_duplicate_id bigint;
  v_ids bigint[] := ARRAY[]::bigint[];
  v_prefix text;
BEGIN
  IF p_source_list_id = p_target_list_id OR 2 <> (
    SELECT count(*) FROM public.lead_lists l
    WHERE l.id IN (p_source_list_id, p_target_list_id) AND l.organization_id = p_organization_id
      AND l.source_type = 'table' AND l.status IS DISTINCT FROM 'archived'
  ) THEN
    RAISE EXCEPTION 'Choose another table in this workspace.' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.list_rows r JOIN public.list_columns c
      ON c.list_id = r.list_id AND c.organization_id = r.organization_id
    WHERE r.list_id = p_source_list_id AND r.organization_id = p_organization_id AND r.id = p_source_row_id
      AND c.id = p_column_id AND c.type = 'enrichment' AND c.config->>'kind' = 'table_route'
      AND c.config->>'target_list_id' = p_target_list_id::text
  ) THEN
    RAISE EXCEPTION 'The routing column or source row is unavailable.' USING ERRCODE = '22023';
  END IF;
  IF p_mode IS NULL OR p_mode NOT IN ('copy', 'upsert', 'fan_out') OR p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
    RAISE EXCEPTION 'Choose a supported routing mode and supply the mapped rows.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_rows) NOT BETWEEN 1 AND (CASE WHEN p_mode = 'fan_out' THEN 100 ELSE 1 END)
    OR octet_length(p_rows::text) > 256000 THEN
    RAISE EXCEPTION 'The route can write up to 100 destination rows with a combined size of 256 KB.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_rows) r WHERE jsonb_typeof(r) <> 'object' OR r = '{}'::jsonb
  ) THEN
    RAISE EXCEPTION 'Each routed row needs at least one mapped field.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_rows) r CROSS JOIN LATERAL jsonb_object_keys(r) k
    WHERE NOT EXISTS (
      SELECT 1 FROM public.list_columns c WHERE c.list_id = p_target_list_id AND c.organization_id = p_organization_id
        AND c.key = k AND c.type IN ('text', 'number', 'url', 'email', 'phone', 'boolean')
    )
  ) THEN
    RAISE EXCEPTION 'Select existing editable destination columns for the mappings.' USING ERRCODE = '22023';
  END IF;

  -- Serialize writes to one destination, including two routes using the same
  -- upsert field. Individual row insertion fires the normal list count trigger.
  PERFORM 1 FROM public.lead_lists l WHERE l.id = p_target_list_id AND l.organization_id = p_organization_id
    AND l.source_type = 'table' AND l.status IS DISTINCT FROM 'archived' FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The destination table is unavailable.' USING ERRCODE = '22023';
  END IF;

  IF p_mode = 'upsert' THEN
    v_row := p_rows->0;
    IF p_target_key IS NULL OR NOT (v_row ? p_target_key)
      OR jsonb_typeof(v_row->p_target_key) NOT IN ('string', 'number', 'boolean') OR v_row->p_target_key = '""'::jsonb THEN
      RAISE EXCEPTION 'The destination match column needs a nonempty scalar value.' USING ERRCODE = '22023';
    END IF;
    SELECT min(id), CASE WHEN count(*) > 1 THEN max(id) END INTO v_destination_id, v_duplicate_id
    FROM (
      SELECT r.id FROM public.list_rows r
      WHERE r.list_id = p_target_list_id AND r.organization_id = p_organization_id
        AND r.data @> jsonb_build_object(p_target_key, v_row->p_target_key)
        AND r.data->p_target_key = v_row->p_target_key
      ORDER BY r.id LIMIT 2
    ) AS hits;
    IF v_duplicate_id IS NOT NULL THEN
      RAISE EXCEPTION 'More than one destination row matches the upsert key.' USING ERRCODE = '22023';
    END IF;
    IF v_destination_id IS NOT NULL THEN
      UPDATE public.list_rows SET data = data || v_row, updated_at = clock_timestamp()
      WHERE id = v_destination_id AND organization_id = p_organization_id AND list_id = p_target_list_id
      RETURNING id INTO v_destination_id;
    END IF;
    IF v_destination_id IS NULL THEN
      INSERT INTO public.list_rows (organization_id, list_id, data)
      VALUES (p_organization_id, p_target_list_id, v_row) RETURNING id INTO v_destination_id;
    END IF;
    RETURN jsonb_build_object('row_count', 1, 'row_ids', jsonb_build_array(v_destination_id));
  END IF;

  -- Stable copy identity across retries. Fan-out uses mapped item content and
  -- occurrence, so an unchanged item's sort position can change without duplicates.
  v_prefix := 'route:' || p_column_id::text || ':' || p_source_row_id::text || ':';
  FOR v_row IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
    v_identity := 'copy';
    IF p_mode = 'fan_out' THEN
      v_identity := encode(sha256(convert_to(v_row::text, 'UTF8')), 'hex');
      v_occurrence := coalesce((v_occurrences->>v_identity)::integer, 0) + 1;
      v_occurrences := jsonb_set(v_occurrences, ARRAY[v_identity], to_jsonb(v_occurrence));
      v_identity := v_identity || ':' || v_occurrence::text;
    END IF;
    INSERT INTO public.list_rows (organization_id, list_id, data, dedupe_key)
    VALUES (p_organization_id, p_target_list_id, v_row, v_prefix || v_identity)
    ON CONFLICT (list_id, dedupe_key) DO NOTHING RETURNING id INTO v_destination_id;
    IF v_destination_id IS NULL THEN
      SELECT r.id INTO v_destination_id FROM public.list_rows r
      WHERE r.list_id = p_target_list_id AND r.organization_id = p_organization_id AND r.dedupe_key = v_prefix || v_identity;
    END IF;
    v_ids := array_append(v_ids, v_destination_id);
  END LOOP;
  RETURN jsonb_build_object('row_count', cardinality(v_ids), 'row_ids', to_jsonb(v_ids));
END;
$$;

ALTER FUNCTION "public"."route_table_action_rows"("p_organization_id" "uuid", "p_source_list_id" "uuid", "p_source_row_id" bigint, "p_column_id" "uuid", "p_target_list_id" "uuid", "p_mode" "text", "p_target_key" "text", "p_rows" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."save_managed_meta_ads_connection"("p_organization_id" "uuid", "p_user_id" "uuid", "p_app_id" "text", "p_token_encrypted" "text", "p_expires_at" timestamp with time zone, "p_external_user_id" "text", "p_external_user_name" "text", "p_scopes" "text"[], "p_accounts" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  connection_id uuid;
begin
  if coalesce(public.get_user_org_role(p_user_id, p_organization_id)::text, '') not in ('owner', 'admin', 'super_admin') then
    raise exception 'Only a workspace owner or admin can connect Meta Ads' using errcode = '42501';
  end if;

  if jsonb_array_length(p_accounts) = 0 then
    raise exception 'No Meta ad accounts were returned';
  end if;

  insert into public.ad_connections (
    organization_id, platform, auth_method, app_id, access_token_encrypted,
    token_expires_at, external_user_id, external_user_name, scopes, status, connected_by
  ) values (
    p_organization_id, 'meta', 'oauth', p_app_id, p_token_encrypted,
    p_expires_at, p_external_user_id, p_external_user_name, p_scopes, 'active', p_user_id
  )
  on conflict (organization_id, platform) do update set
    auth_method = excluded.auth_method, app_id = excluded.app_id, app_secret_encrypted = null,
    access_token_encrypted = excluded.access_token_encrypted, token_expires_at = excluded.token_expires_at,
    external_user_id = excluded.external_user_id, external_user_name = excluded.external_user_name,
    scopes = excluded.scopes, status = excluded.status, connected_by = excluded.connected_by, last_error = null
  returning id into connection_id;

  update public.ad_accounts as existing
  set enabled = false
  where existing.organization_id = p_organization_id and existing.platform = 'meta' and existing.enabled
    and not exists (select 1 from jsonb_array_elements(p_accounts) as account where account->>'id' = existing.external_id);

  insert into public.ad_accounts (
    organization_id, connection_id, platform, external_id, name, currency, timezone_name, account_status
  )
  select p_organization_id, connection_id, 'meta', account.id, account.name, account.currency,
         account.timezone_name, account.account_status
  from jsonb_to_recordset(p_accounts) as account(id text, name text, currency text, timezone_name text, account_status integer)
  on conflict (organization_id, platform, external_id) do update set
    name = excluded.name, currency = excluded.currency, timezone_name = excluded.timezone_name,
    account_status = excluded.account_status, sync_error = null;
end;
$$;

ALTER FUNCTION "public"."save_managed_meta_ads_connection"("p_organization_id" "uuid", "p_user_id" "uuid", "p_app_id" "text", "p_token_encrypted" "text", "p_expires_at" timestamp with time zone, "p_external_user_id" "text", "p_external_user_name" "text", "p_scopes" "text"[], "p_accounts" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."save_managed_meta_page_connection"("p_organization_id" "uuid", "p_user_id" "uuid", "p_capability" "text", "p_token_encrypted" "text", "p_expires_at" timestamp with time zone) RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if coalesce(public.get_user_org_role(p_user_id, p_organization_id)::text, '') not in ('owner', 'admin', 'super_admin') then
    raise exception 'Only a workspace owner or admin can connect Facebook Pages' using errcode = '42501';
  end if;
  insert into public.meta_page_connections (organization_id, capability, access_token_encrypted, token_expires_at)
  values (p_organization_id, p_capability, p_token_encrypted, p_expires_at)
  on conflict (organization_id, capability) do update set
    access_token_encrypted = excluded.access_token_encrypted,
    token_expires_at = excluded.token_expires_at,
    connected_at = now();
end;
$$;

ALTER FUNCTION "public"."save_managed_meta_page_connection"("p_organization_id" "uuid", "p_user_id" "uuid", "p_capability" "text", "p_token_encrypted" "text", "p_expires_at" timestamp with time zone) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."save_meta_discover_ads"("p_org" "uuid", "p_ads" "jsonb") RETURNS integer
    LANGUAGE "sql"
    SET "search_path" TO 'public'
    AS $$
  WITH saved AS (
    INSERT INTO public.competitor_ads AS existing (
      organization_id, ad_archive_id, page_id, page_name, body, title, started_at,
      ended_at, platforms, last_seen_at, meta_archive_seen_at
    )
    SELECT p_org, row.ad_archive_id, row.page_id, row.page_name, row.body, row.title,
      row.started_at, row.ended_at, coalesce(row.platforms, ARRAY[]::text[]), now(), now()
    FROM jsonb_to_recordset(p_ads) AS row (
      ad_archive_id text, page_id text, page_name text, body text, title text,
      started_at timestamptz, ended_at timestamptz, platforms text[]
    )
    ON CONFLICT (organization_id, ad_archive_id) DO UPDATE SET
      page_id = coalesce(excluded.page_id, existing.page_id),
      page_name = coalesce(excluded.page_name, existing.page_name),
      body = coalesce(excluded.body, existing.body),
      title = coalesce(excluded.title, existing.title),
      started_at = coalesce(excluded.started_at, existing.started_at),
      ended_at = coalesce(excluded.ended_at, existing.ended_at),
      platforms = CASE WHEN cardinality(excluded.platforms) > 0 THEN excluded.platforms ELSE existing.platforms END,
      last_seen_at = excluded.last_seen_at,
      meta_archive_seen_at = excluded.meta_archive_seen_at
    RETURNING 1
  ) SELECT count(*)::integer FROM saved;
$$;

ALTER FUNCTION "public"."save_meta_discover_ads"("p_org" "uuid", "p_ads" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."set_direct_youtube_pilot"("p_organization_id" "uuid", "p_client_id" "text", "p_client_secret" "text", "p_return_origin" "text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
BEGIN
  IF p_organization_id IS NULL
    OR NOT EXISTS (SELECT 1 FROM public.organizations WHERE id = p_organization_id)
    OR p_client_id IS NULL OR p_client_id !~ '^[A-Za-z0-9_-]+[.]apps[.]googleusercontent[.]com$'
    OR p_client_secret IS NULL OR p_client_secret !~ '^[A-Za-z0-9_-]+$'
    OR p_return_origin IS NULL OR p_return_origin !~ '^https://[a-z0-9][a-z0-9.-]*[.][a-z]+$'
  THEN
    RETURN false;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('aca_direct_youtube_pilot', 0));
  IF EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'aca_direct_youtube_pilot') THEN
    RETURN false;
  END IF;

  PERFORM vault.create_secret(
    jsonb_build_object(
      'organization_id', p_organization_id,
      'client_id', p_client_id,
      'client_secret', p_client_secret,
      'return_origin', p_return_origin
    )::text,
    'aca_direct_youtube_pilot'
  );
  RETURN true;
EXCEPTION
  WHEN unique_violation THEN RETURN false;
END;
$_$;

ALTER FUNCTION "public"."set_direct_youtube_pilot"("p_organization_id" "uuid", "p_client_id" "text", "p_client_secret" "text", "p_return_origin" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."set_list_cell"("p_list_id" "uuid", "p_row_id" bigint, "p_key" "text", "p_value" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $_$
BEGIN
  IF p_key IS NULL OR p_key !~ '^[a-z0-9_]+$' THEN RAISE EXCEPTION 'Invalid column key: %', p_key; END IF;
  UPDATE public.list_rows
     SET data = CASE WHEN p_value IS NULL OR p_value = 'null'::jsonb THEN data - p_key ELSE jsonb_set(data, ARRAY[p_key], p_value, true) END
   WHERE list_id = p_list_id AND id = p_row_id;
END $_$;

ALTER FUNCTION "public"."set_list_cell"("p_list_id" "uuid", "p_row_id" bigint, "p_key" "text", "p_value" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."set_list_cells_bulk"("p_list_id" "uuid", "p_row_ids" bigint[], "p_key" "text", "p_value" "jsonb") RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $_$
DECLARE
  v_count integer := 0;
BEGIN
  IF p_key IS NULL OR p_key !~ '^[a-z0-9_]+$' THEN
    RAISE EXCEPTION 'Invalid column key: %', p_key;
  END IF;
  IF p_row_ids IS NULL OR array_length(p_row_ids, 1) IS NULL THEN
    RETURN 0;
  END IF;
  UPDATE public.list_rows
     SET data = CASE
                  WHEN p_value IS NULL OR p_value = 'null'::jsonb THEN data - p_key
                  ELSE jsonb_set(data, ARRAY[p_key], p_value, true)
                END,
         updated_at = now()
   WHERE list_id = p_list_id
     AND id = ANY(p_row_ids);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END
$_$;

ALTER FUNCTION "public"."set_list_cells_bulk"("p_list_id" "uuid", "p_row_ids" bigint[], "p_key" "text", "p_value" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."set_list_rows_contact"("p_list_id" "uuid", "p_pairs" "jsonb") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE n INTEGER;
BEGIN
  UPDATE public.list_rows r
     SET contact_id = x.contact_id
    FROM jsonb_to_recordset(p_pairs) AS x(id BIGINT, contact_id UUID)
   WHERE r.list_id = p_list_id AND r.id = x.id AND r.contact_id IS DISTINCT FROM x.contact_id;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

ALTER FUNCTION "public"."set_list_rows_contact"("p_list_id" "uuid", "p_pairs" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."set_table_source_refresh"("p_organization_id" "uuid", "p_list_id" "uuid", "p_schedule" "text", "p_mode" "text", "p_identity_field" "text", "p_max_rows" integer) RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_current jsonb;
  v_every interval := public.table_refresh_interval(p_schedule);
  v_max_rows integer;
  v_identity_field text := p_identity_field;
BEGIN
  PERFORM 1 FROM public.lead_lists l WHERE l.id = p_list_id AND l.organization_id = p_organization_id
    AND l.source_type = 'table' AND l.status IS DISTINCT FROM 'archived' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE SQLSTATE 'PT404' USING MESSAGE = 'Table not found.';
  END IF;
  v_current := public.get_table_source_refresh(p_organization_id, p_list_id);
  IF (v_current->>'supported')::boolean IS NOT TRUE THEN
    RAISE SQLSTATE '22023' USING MESSAGE = 'This table does not have a saved import to refresh.';
  END IF;
  IF p_schedule IS NULL OR (p_schedule <> 'off' AND v_every IS NULL)
    OR p_mode IS NULL OR p_mode NOT IN ('append','upsert') THEN
    RAISE SQLSTATE '22023' USING MESSAGE = 'Choose a supported refresh schedule and mode.';
  END IF;
  v_max_rows := coalesce(p_max_rows, (v_current->>'max_rows')::integer);
  IF v_max_rows NOT BETWEEN 1 AND 50000 THEN
    RAISE SQLSTATE '22023' USING MESSAGE = 'Choose a refresh limit between 1 and 50,000 rows.';
  END IF;
  IF v_current->>'source' = 'finder' THEN
    IF p_mode <> 'append' THEN
      RAISE SQLSTATE '22023' USING MESSAGE = 'Finder refreshes can add new records using the provider identity.';
    END IF;
    v_identity_field := 'provider_identity';
  END IF;
  IF v_identity_field IS NULL AND p_schedule = 'off' THEN
    UPDATE public.table_source_refreshes SET schedule = 'off', next_refresh_at = NULL WHERE list_id = p_list_id;
    RETURN public.get_table_source_refresh(p_organization_id, p_list_id);
  END IF;
  IF NOT (v_current->'identity_fields' @> jsonb_build_array(jsonb_build_object('value', v_identity_field)))
    OR v_identity_field IS NULL THEN
    RAISE SQLSTATE '22023' USING MESSAGE = 'Choose an imported field that uniquely identifies each source record.';
  END IF;

  INSERT INTO public.table_source_refreshes AS refresh
    (list_id, schedule, mode, identity_field, max_rows, next_refresh_at)
  VALUES (p_list_id, p_schedule, p_mode, v_identity_field, v_max_rows, now() + v_every)
  ON CONFLICT (list_id) DO UPDATE SET
    schedule = EXCLUDED.schedule, mode = EXCLUDED.mode, identity_field = EXCLUDED.identity_field,
    max_rows = EXCLUDED.max_rows,
    identity_initialized = refresh.identity_initialized AND refresh.identity_field = EXCLUDED.identity_field,
    next_refresh_at = CASE WHEN EXCLUDED.schedule = refresh.schedule THEN refresh.next_refresh_at ELSE EXCLUDED.next_refresh_at END;
  RETURN public.get_table_source_refresh(p_organization_id, p_list_id);
END;
$$;

ALTER FUNCTION "public"."set_table_source_refresh"("p_organization_id" "uuid", "p_list_id" "uuid", "p_schedule" "text", "p_mode" "text", "p_identity_field" "text", "p_max_rows" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."settle_direct_youtube_first_comment"("p_queue_id" "uuid", "p_lease_token" "uuid", "p_state" "text", "p_comment_id" "text", "p_message" "text", "p_due_at" timestamp with time zone) RETURNS boolean
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  job public.direct_youtube_first_comments%ROWTYPE;
BEGIN
  -- Use the same lock order (queue row, then comment job) as the enqueue path.
  PERFORM 1 FROM public.publish_queue WHERE id = p_queue_id AND status = 'published' FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public.direct_youtube_first_comments SET
    state = p_state, comment_id = p_comment_id, due_at = p_due_at,
    lease_token = NULL, lease_until = '-infinity'
  WHERE queue_id = p_queue_id AND lease_token = p_lease_token RETURNING * INTO job;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public.publish_queue SET publish_content = jsonb_set(publish_content, '{youtubeComment}',
    jsonb_strip_nulls(jsonb_build_object('state', p_state, 'id', p_comment_id, 'message', p_message)))
  WHERE id = p_queue_id AND organization_id = job.organization_id;
  RETURN true;
END;
$$;

ALTER FUNCTION "public"."settle_direct_youtube_first_comment"("p_queue_id" "uuid", "p_lease_token" "uuid", "p_state" "text", "p_comment_id" "text", "p_message" "text", "p_due_at" timestamp with time zone) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."settle_direct_youtube_transfer"("p_queue_id" "uuid", "p_lease_token" "uuid", "p_state" "text", "p_bytes_sent" bigint, "p_total_bytes" bigint, "p_video_id" "text", "p_error" "text", "p_next_attempt_at" timestamp with time zone) RETURNS boolean
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  item public.publish_queue%ROWTYPE;
  job public.direct_youtube_transfers%ROWTYPE;
BEGIN
  SELECT * INTO item FROM public.publish_queue WHERE id = p_queue_id AND status = 'publishing' FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public.direct_youtube_transfers SET
    state = p_state,
    bytes_sent = p_bytes_sent,
    total_bytes = p_total_bytes,
    video_id = p_video_id,
    session_encrypted = CASE WHEN p_state = 'uploading' THEN session_encrypted ELSE NULL END,
    lease_token = NULL,
    lease_expires_at = '-infinity',
    next_attempt_at = p_next_attempt_at
  WHERE queue_id = p_queue_id AND organization_id = item.organization_id AND lease_token = p_lease_token
  RETURNING * INTO job;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public.publish_queue SET
    status = CASE WHEN p_state = 'published' THEN 'published' WHEN p_state = 'failed' THEN 'failed' ELSE 'publishing' END,
    published_at = CASE WHEN p_state = 'published' THEN now() ELSE published_at END,
    last_error = p_error,
    publish_content = jsonb_set(publish_content, '{youtubeTransfer}', jsonb_strip_nulls(jsonb_build_object(
      'phase', p_state, 'bytesSent', p_bytes_sent, 'totalBytes', p_total_bytes, 'videoId', p_video_id
    )), true)
  WHERE id = p_queue_id;
  RETURN true;
END;
$$;

ALTER FUNCTION "public"."settle_direct_youtube_transfer"("p_queue_id" "uuid", "p_lease_token" "uuid", "p_state" "text", "p_bytes_sent" bigint, "p_total_bytes" bigint, "p_video_id" "text", "p_error" "text", "p_next_attempt_at" timestamp with time zone) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."sign_phish_card"("p_body" "text") RETURNS "text"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_key TEXT;
BEGIN
  IF p_body IS NULL OR length(p_body) > 6000 THEN
    RETURN NULL;
  END IF;
  SELECT decrypted_secret INTO v_key
    FROM vault.decrypted_secrets
   WHERE name = 'phish_card_secret'
   LIMIT 1;
  IF v_key IS NULL OR v_key = '' THEN
    RETURN NULL;
  END IF;
  RETURN translate(encode(extensions.hmac(p_body, v_key, 'sha256'), 'base64'), '+/=', '-_');
END;
$$;

ALTER FUNCTION "public"."sign_phish_card"("p_body" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."sign_phish_card"("p_body" "text") IS 'base64url HMAC-SHA256 of a phish-card token body with Vault secret phish_card_secret; NULL when unset. Service role only.';

CREATE OR REPLACE FUNCTION "public"."signal_activity_row_data"("a" "public"."signal_activity_log") RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $_$
  SELECT jsonb_strip_nulls(jsonb_build_object(
    'company_name',     a.data->>'company_name',
    'company_url',      nullif(regexp_replace(regexp_replace(regexp_replace(lower(coalesce(a.data->>'domain', a.data->>'company_website', '')),
                          '^https?://', ''), '^www\.', ''), '/.*$', ''), ''),
    'company_linkedin', a.data->>'company_linkedin',
    'industry',         a.data->>'company_industry',
    'employee_count',   a.data->>'company_employee_count',
    'signal_type',      initcap(replace(coalesce(a.signal_type, ''), '_', ' ')),
    'signal_detail',    coalesce(a.signal_detail, a.data->>'outreach_context'),
    'signal_date',      a.data->>'signal_date',
    'evidence_url',     a.data->>'evidence_url',
    'icp_score',        a.icp_score,
    'icp_reasoning',    a.data->>'icp_reasoning',
    'signal_status',    CASE a.outcome WHEN 'enrolled' THEN 'ICP fit' WHEN 'review_pending' THEN 'Needs review' ELSE a.outcome END,
    'detected_at',      to_char(a.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD')
  ));
$_$;

ALTER FUNCTION "public"."signal_activity_row_data"("a" "public"."signal_activity_log") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."signal_activity_row_key"("a" "public"."signal_activity_log") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    AS $$ SELECT 'sig:' || coalesce(a.signal_dedup_key, a.data->>'signal_dedup_key', a.id::text) $$;

ALTER FUNCTION "public"."signal_activity_row_key"("a" "public"."signal_activity_log") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."signal_activity_to_table"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_table uuid;
  v_pack  text;
  v_url   text;
BEGIN
  SELECT pack_key INTO v_pack FROM pack_subscriptions WHERE id = NEW.subscription_id;

  IF signal_pack_is_people(v_pack) THEN
    IF NEW.outcome NOT IN ('enrolled', 'review_pending', 'dropped_below_threshold') THEN
      RETURN NEW;
    END IF;
    v_table := signal_table_for(NEW.organization_id, NEW.subscription_id);
    v_url := signal_person_url(NEW.data);
    IF v_table IS NULL OR v_url IS NULL THEN
      RETURN NEW;
    END IF;
    UPDATE list_rows
       SET data = data || jsonb_strip_nulls(jsonb_build_object(
             'icp_score', NEW.icp_score,
             'icp_reasoning', NEW.data->>'icp_reasoning',
             'signal_status', CASE NEW.outcome WHEN 'enrolled' THEN 'ICP fit' WHEN 'review_pending' THEN 'Needs review' ELSE 'Below ICP fit' END)),
           updated_at = now()
     WHERE list_id = v_table AND dedupe_key = 'person:' || v_url;
    RETURN NEW;
  END IF;

  IF NEW.outcome NOT IN ('enrolled', 'review_pending') THEN
    RETURN NEW;
  END IF;
  v_table := signal_table_for(NEW.organization_id, NEW.subscription_id);
  IF v_table IS NULL THEN
    RETURN NEW;
  END IF;

  INSERT INTO list_rows (list_id, organization_id, data, dedupe_key)
  VALUES (v_table, NEW.organization_id, signal_activity_row_data(NEW), signal_activity_row_key(NEW))
  ON CONFLICT (list_id, dedupe_key)
  DO UPDATE SET data = list_rows.data || EXCLUDED.data, updated_at = now();

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'signal_activity_to_table failed for activity %: %', NEW.id, SQLERRM;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."signal_activity_to_table"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."signal_known_engagements"("p_subscription_id" "uuid", "p_evidence" "text"[]) RETURNS SETOF "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT DISTINCT signal_person_url(a.data) || '|' || lower(coalesce(a.data->>'evidence_url', '') || '|' ||
         coalesce(a.data->'raw_signal'->>'type', a.data->'raw_signal'->>'engagement_kind', 'signal'))
  FROM signal_activity_log a
  WHERE a.subscription_id = p_subscription_id
    AND a.outcome IN ('enrolled', 'review_pending', 'dropped_below_threshold')
    AND a.data->>'evidence_url' = ANY (p_evidence)
    AND signal_person_url(a.data) IS NOT NULL
$$;

ALTER FUNCTION "public"."signal_known_engagements"("p_subscription_id" "uuid", "p_evidence" "text"[]) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."signal_pack_is_people"("p_pack_key" "text") RETURNS boolean
    LANGUAGE "sql" IMMUTABLE
    AS $$ SELECT p_pack_key IN ('linkedin_post_engagement', 'linkedin_post_intent', 'unipile_inbound') $$;

ALTER FUNCTION "public"."signal_pack_is_people"("p_pack_key" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."signal_person_url"("p_data" "jsonb") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    AS $_$
  SELECT nullif(lower(regexp_replace(split_part(split_part(coalesce(
    p_data->'raw_signal'->'actor'->>'linkedinUrl',
    p_data->'raw_signal'->'author'->>'linkedinUrl',
    p_data->'raw_signal'->>'engager_linkedin_url',
    p_data->'raw_signal'->>'linkedinUrl',
    p_data->>'person_linkedin_url',
    ''), '?', 1), '#', 1), '/+$', '')), '')
$_$;

ALTER FUNCTION "public"."signal_person_url"("p_data" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."signal_profile_label"("p_value" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    AS $_$
  SELECT CASE
    WHEN nullif(trim(p_value), '') IS NULL THEN NULL
    WHEN p_value ~* 'linkedin\.com/(in|company|school)/' THEN
      initcap(replace(regexp_replace(
        (regexp_match(p_value, 'linkedin\.com/(?:in|company|school)/([^/?#]+)', 'i'))[1],
        '-[a-z0-9]*[0-9][a-z0-9]{4,}$', '', 'i'), '-', ' '))
    ELSE trim(p_value)
  END
$_$;

ALTER FUNCTION "public"."signal_profile_label"("p_value" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."signal_schedule_interval"("p_schedule" "text") RETURNS interval
    LANGUAGE "sql" IMMUTABLE
    AS $$
  SELECT CASE p_schedule
    WHEN 'daily'     THEN interval '1 day'
    WHEN 'weekly'    THEN interval '7 days'
    WHEN 'biweekly'  THEN interval '14 days'
    WHEN 'monthly'   THEN interval '1 month'
    WHEN 'quarterly' THEN interval '3 months'
  END
$$;

ALTER FUNCTION "public"."signal_schedule_interval"("p_schedule" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."signal_table_for"("p_org" "uuid", "p_subscription_id" "uuid") RETURNS "uuid"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT id
  FROM lead_lists
  WHERE organization_id = p_org
    AND source_type = 'table'
    AND coalesce(status, 'active') <> 'archived'
    AND source_config->>'kind' = 'signal'
    AND (source_config->>'signal_subscription_id' = p_subscription_id::text
         OR coalesce(source_config->'signal_subscription_ids', '[]'::jsonb) ? p_subscription_id::text)
  ORDER BY created_at
  LIMIT 1
$$;

ALTER FUNCTION "public"."signal_table_for"("p_org" "uuid", "p_subscription_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."smart_list_eligible_contacts_for_flat_criteria_legacy"("p_org_id" "uuid", "p_criteria" "jsonb", "p_candidate_ids" "uuid"[] DEFAULT NULL::"uuid"[]) RETURNS SETOF "uuid"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $_$
DECLARE
  v_source TEXT; v_status TEXT; v_tags TEXT[];
  v_min_score INTEGER; v_max_score INTEGER;
  v_pipeline_id UUID; v_stage_id UUID; v_owner_user_id UUID;
  v_created_days_ago INTEGER; v_activity_days_ago INTEGER;
  v_has_email BOOLEAN; v_has_linkedin BOOLEAN;
  v_icp_product_id UUID; v_min_icp_score INTEGER; v_max_icp_score INTEGER;
  v_min_dm_score INTEGER; v_max_dm_score INTEGER;
  v_industries TEXT[]; v_company_sizes TEXT[]; v_seniorities TEXT[]; v_departments TEXT[];
  v_countries TEXT[]; v_cities TEXT[]; v_technologies TEXT[];
  v_is_b2b BOOLEAN; v_revenue_models TEXT[];
  v_has_outbound_motion BOOLEAN; v_hiring_sales_roles BOOLEAN; v_runs_ads BOOLEAN;
  v_detected_technologies TEXT[]; v_detected_tech_all BOOLEAN; v_excluded_technologies TEXT[];
  v_custom_questions JSONB; v_custom_fields JSONB;
  v_email_verified BOOLEAN; v_email_quality TEXT[]; v_min_email_confidence INTEGER; v_email_type TEXT;
  v_has_enrichment_data BOOLEAN; v_has_notion_url BOOLEAN; v_seg_firewall TEXT; v_ai_analysis_status TEXT;
  v_signal_types TEXT[]; v_signal_subscription_id TEXT; v_min_discovery_score INTEGER; v_signal_max_age_days INTEGER;
BEGIN
  IF p_criteria IS NULL THEN RETURN; END IF;

  v_source := NULLIF(p_criteria->>'source', '');
  v_status := NULLIF(p_criteria->>'status', '');
  v_min_score := NULLIF(p_criteria->>'min_score', '')::INTEGER;
  v_max_score := NULLIF(p_criteria->>'max_score', '')::INTEGER;
  v_pipeline_id := NULLIF(p_criteria->>'pipeline_id', '')::UUID;
  v_stage_id := NULLIF(p_criteria->>'stage_id', '')::UUID;
  v_owner_user_id := NULLIF(p_criteria->>'owner_user_id', '')::UUID;
  v_created_days_ago := NULLIF(p_criteria->>'created_days_ago', '')::INTEGER;
  v_activity_days_ago := NULLIF(p_criteria->>'activity_days_ago', '')::INTEGER;
  v_has_email := NULLIF(p_criteria->>'has_email', '')::BOOLEAN;
  v_has_linkedin := NULLIF(p_criteria->>'has_linkedin', '')::BOOLEAN;
  v_icp_product_id := NULLIF(p_criteria->>'icp_product_id', '')::UUID;
  v_min_icp_score := NULLIF(p_criteria->>'min_icp_score', '')::INTEGER;
  v_max_icp_score := NULLIF(p_criteria->>'max_icp_score', '')::INTEGER;
  v_min_dm_score := NULLIF(p_criteria->>'min_dm_score', '')::INTEGER;
  v_max_dm_score := NULLIF(p_criteria->>'max_dm_score', '')::INTEGER;
  v_is_b2b := NULLIF(p_criteria->>'is_b2b', '')::BOOLEAN;
  v_has_outbound_motion := NULLIF(p_criteria->>'has_outbound_motion', '')::BOOLEAN;
  v_hiring_sales_roles := NULLIF(p_criteria->>'hiring_sales_roles', '')::BOOLEAN;
  v_runs_ads := NULLIF(p_criteria->>'runs_ads', '')::BOOLEAN;
  v_detected_tech_all := NULLIF(p_criteria->>'detected_tech_match_all', '')::BOOLEAN;
  v_email_verified := NULLIF(p_criteria->>'email_verified', '')::BOOLEAN;
  v_min_email_confidence := NULLIF(p_criteria->>'min_email_confidence', '')::INTEGER;
  v_email_type := NULLIF(p_criteria->>'email_type', '');
  v_has_enrichment_data := NULLIF(p_criteria->>'has_enrichment_data', '')::BOOLEAN;
  v_has_notion_url := NULLIF(p_criteria->>'has_notion_url', '')::BOOLEAN;
  v_seg_firewall := NULLIF(p_criteria->>'seg_firewall', '');
  v_ai_analysis_status := NULLIF(p_criteria->>'ai_analysis_status', '');
  v_signal_subscription_id := NULLIF(p_criteria->>'signal_subscription_id', '');
  v_min_discovery_score := NULLIF(p_criteria->>'min_discovery_score', '')::INTEGER;
  v_signal_max_age_days := NULLIF(p_criteria->>'signal_max_age_days', '')::INTEGER;

  IF v_ai_analysis_status IS NOT NULL
    AND v_ai_analysis_status NOT IN ('not_analyzed','analyzing','analyzed','failed','no_data')
  THEN v_ai_analysis_status := NULL; END IF;

  IF jsonb_typeof(p_criteria->'tags') = 'array' AND jsonb_array_length(p_criteria->'tags') > 0 THEN
    SELECT ARRAY(SELECT jsonb_array_elements_text(p_criteria->'tags')) INTO v_tags;
  END IF;
  IF jsonb_typeof(p_criteria->'industries') = 'array' AND jsonb_array_length(p_criteria->'industries') > 0 THEN
    SELECT ARRAY(SELECT LOWER(jsonb_array_elements_text(p_criteria->'industries'))) INTO v_industries;
  END IF;
  IF jsonb_typeof(p_criteria->'company_sizes') = 'array' AND jsonb_array_length(p_criteria->'company_sizes') > 0 THEN
    SELECT ARRAY(SELECT LOWER(jsonb_array_elements_text(p_criteria->'company_sizes'))) INTO v_company_sizes;
  END IF;
  IF jsonb_typeof(p_criteria->'seniorities') = 'array' AND jsonb_array_length(p_criteria->'seniorities') > 0 THEN
    SELECT ARRAY(SELECT LOWER(jsonb_array_elements_text(p_criteria->'seniorities'))) INTO v_seniorities;
  END IF;
  IF jsonb_typeof(p_criteria->'departments') = 'array' AND jsonb_array_length(p_criteria->'departments') > 0 THEN
    SELECT ARRAY(SELECT LOWER(jsonb_array_elements_text(p_criteria->'departments'))) INTO v_departments;
  END IF;
  IF jsonb_typeof(p_criteria->'countries') = 'array' AND jsonb_array_length(p_criteria->'countries') > 0 THEN
    SELECT ARRAY(SELECT LOWER(jsonb_array_elements_text(p_criteria->'countries'))) INTO v_countries;
  END IF;
  IF jsonb_typeof(p_criteria->'cities') = 'array' AND jsonb_array_length(p_criteria->'cities') > 0 THEN
    SELECT ARRAY(SELECT LOWER(jsonb_array_elements_text(p_criteria->'cities'))) INTO v_cities;
  END IF;
  IF jsonb_typeof(p_criteria->'technologies') = 'array' AND jsonb_array_length(p_criteria->'technologies') > 0 THEN
    SELECT ARRAY(SELECT jsonb_array_elements_text(p_criteria->'technologies')) INTO v_technologies;
  END IF;
  IF jsonb_typeof(p_criteria->'revenue_models') = 'array' AND jsonb_array_length(p_criteria->'revenue_models') > 0 THEN
    SELECT ARRAY(SELECT LOWER(jsonb_array_elements_text(p_criteria->'revenue_models'))) INTO v_revenue_models;
  END IF;
  IF jsonb_typeof(p_criteria->'detected_technologies') = 'array' AND jsonb_array_length(p_criteria->'detected_technologies') > 0 THEN
    SELECT ARRAY(SELECT jsonb_array_elements_text(p_criteria->'detected_technologies')) INTO v_detected_technologies;
  END IF;
  IF jsonb_typeof(p_criteria->'excluded_technologies') = 'array' AND jsonb_array_length(p_criteria->'excluded_technologies') > 0 THEN
    SELECT ARRAY(SELECT jsonb_array_elements_text(p_criteria->'excluded_technologies')) INTO v_excluded_technologies;
  END IF;
  IF jsonb_typeof(p_criteria->'email_quality') = 'array' AND jsonb_array_length(p_criteria->'email_quality') > 0 THEN
    SELECT ARRAY(SELECT jsonb_array_elements_text(p_criteria->'email_quality')) INTO v_email_quality;
  END IF;
  IF jsonb_typeof(p_criteria->'signal_types') = 'array' AND jsonb_array_length(p_criteria->'signal_types') > 0 THEN
    SELECT ARRAY(SELECT jsonb_array_elements_text(p_criteria->'signal_types')) INTO v_signal_types;
  END IF;
  IF jsonb_typeof(p_criteria->'custom_questions') = 'array' AND jsonb_array_length(p_criteria->'custom_questions') > 0 THEN
    v_custom_questions := p_criteria->'custom_questions';
  END IF;
  IF jsonb_typeof(p_criteria->'custom_field_conditions') = 'array' AND jsonb_array_length(p_criteria->'custom_field_conditions') > 0 THEN
    v_custom_fields := p_criteria->'custom_field_conditions';
  END IF;

  RETURN QUERY
  SELECT c.id
  FROM public.crm_contacts c
  WHERE c.organization_id = p_org_id
    -- Candidate pushdown: restricts the scan when the caller already knows the
    -- universe (enrollment filter). NULL = evaluate the whole org, as before.
    AND (p_candidate_ids IS NULL OR c.id = ANY(p_candidate_ids))
    AND (v_source IS NULL OR c.source = v_source)
    AND (v_status IS NULL OR c.status = v_status)
    AND (v_tags IS NULL OR c.tags && v_tags)
    AND (v_min_score IS NULL OR c.lead_score >= v_min_score)
    AND (v_max_score IS NULL OR c.lead_score <= v_max_score)
    AND (v_pipeline_id IS NULL OR c.pipeline_id = v_pipeline_id)
    AND (v_stage_id IS NULL OR c.stage_id = v_stage_id)
    AND (v_owner_user_id IS NULL OR c.owner_user_id = v_owner_user_id)
    AND (v_created_days_ago IS NULL OR c.created_at >= (NOW() - (v_created_days_ago || ' days')::INTERVAL))
    AND (v_activity_days_ago IS NULL OR c.last_activity_at >= (NOW() - (v_activity_days_ago || ' days')::INTERVAL))
    AND (v_has_email IS NULL
      OR (v_has_email = TRUE AND c.primary_email IS NOT NULL AND c.primary_email != '')
      OR (v_has_email = FALSE AND (c.primary_email IS NULL OR c.primary_email = '')))
    AND (v_has_linkedin IS NULL
      OR (v_has_linkedin = TRUE AND c.primary_linkedin_url IS NOT NULL AND c.primary_linkedin_url != '')
      OR (v_has_linkedin = FALSE AND (c.primary_linkedin_url IS NULL OR c.primary_linkedin_url = '')))
    AND (v_icp_product_id IS NULL OR EXISTS (
      SELECT 1 FROM public.contact_product_scores cps
      WHERE cps.contact_id = c.id
        AND cps.product_id = v_icp_product_id
        AND (v_min_icp_score IS NULL OR cps.icp_score >= v_min_icp_score)
        AND (v_max_icp_score IS NULL OR cps.icp_score <= v_max_icp_score)
        AND (v_min_dm_score IS NULL OR cps.decision_maker_score >= v_min_dm_score)
        AND (v_max_dm_score IS NULL OR cps.decision_maker_score <= v_max_dm_score)
    ))
    AND (v_industries IS NULL OR LOWER(c.enrichment_data->'company'->>'industry') = ANY(v_industries))
    AND (v_company_sizes IS NULL OR LOWER(c.enrichment_data->'company'->>'size') = ANY(v_company_sizes))
    AND (v_seniorities IS NULL OR LOWER(c.enrichment_data->>'seniority') = ANY(v_seniorities))
    AND (v_departments IS NULL OR LOWER(c.enrichment_data->>'department') = ANY(v_departments))
    AND (v_countries IS NULL OR LOWER(c.country) = ANY(v_countries))
    AND (v_cities IS NULL OR LOWER(c.city) = ANY(v_cities))
    AND (v_technologies IS NULL OR (c.enrichment_data->'company'->'technologies') @> to_jsonb(v_technologies))
    AND (v_is_b2b IS NULL OR lower(c.enrichment_data->>'is_b2b') = (v_is_b2b)::text)
    AND (v_revenue_models IS NULL OR LOWER(c.enrichment_data->>'revenue_model') = ANY(v_revenue_models))
    AND (v_has_outbound_motion IS NULL OR lower(c.enrichment_data->>'has_outbound_motion') = (v_has_outbound_motion)::text)
    AND (v_hiring_sales_roles IS NULL OR lower(c.enrichment_data->>'hiring_sales_roles') = (v_hiring_sales_roles)::text)
    AND (v_runs_ads IS NULL OR lower(c.enrichment_data->'detected_technologies'->>'runs_paid_ads') = (v_runs_ads)::text)
    AND (v_detected_technologies IS NULL OR (
      CASE WHEN v_detected_tech_all
        THEN (c.enrichment_data->'detected_technologies'->'all') ?& v_detected_technologies
        ELSE (c.enrichment_data->'detected_technologies'->'all') ?| v_detected_technologies
      END))
    AND (v_excluded_technologies IS NULL OR NOT (COALESCE(c.enrichment_data->'detected_technologies'->'all', '[]'::jsonb) ?| v_excluded_technologies))
    AND (v_custom_questions IS NULL OR NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_custom_questions) cond
      WHERE NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(COALESCE(c.enrichment_data->'custom_analysis', '[]'::jsonb)) e
        WHERE e->>'question' = cond->>'question'
          AND COALESCE(TRIM(e->>'answer'), '') <> ''
          AND (NULLIF(cond->>'minScore','') IS NULL OR ((e->>'score') ~ '^-?[0-9]+(\.[0-9]+)?$' AND (e->>'score')::NUMERIC >= (cond->>'minScore')::NUMERIC))
      )
    ))
    AND (v_custom_fields IS NULL OR NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_custom_fields) cond
      WHERE NOT (
        CASE cond->>'operator'
          WHEN 'has_value' THEN c.custom_fields ? (cond->>'fieldKey') AND c.custom_fields->>(cond->>'fieldKey') IS DISTINCT FROM ''
          WHEN 'is_empty' THEN (NOT (c.custom_fields ? (cond->>'fieldKey'))) OR c.custom_fields->>(cond->>'fieldKey') = ''
          WHEN 'equals' THEN c.custom_fields @> jsonb_build_object(cond->>'fieldKey', cond->>'value')
          WHEN 'contains' THEN c.custom_fields ? (cond->>'fieldKey') AND c.custom_fields->>(cond->>'fieldKey') ILIKE '%' || (cond->>'value') || '%'
          ELSE TRUE
        END
      )
    ))
    AND (v_email_verified IS NULL OR lower(c.enrichment_data->>'emailVerified') = (v_email_verified)::text)
    AND (v_email_quality IS NULL OR (
      ('clean' = ANY(v_email_quality) AND c.email_verified_at IS NOT NULL AND c.email_verification_status = 'valid'
        AND COALESCE(c.email_is_catch_all,false)=false AND COALESCE(c.email_is_role,false)=false AND COALESCE(c.email_is_free,false)=false
        AND COALESCE(c.email_is_disposable,false)=false AND COALESCE(c.email_is_spamtrap,false)=false)
      OR ('risky' = ANY(v_email_quality) AND c.email_verified_at IS NOT NULL AND
        (c.email_verification_status='catch_all' OR c.email_is_catch_all=true OR c.email_is_role=true OR c.email_is_free=true)
        AND COALESCE(c.email_is_disposable,false)=false AND COALESCE(c.email_is_spamtrap,false)=false)
      OR ('failed' = ANY(v_email_quality) AND c.email_verified_at IS NOT NULL AND
        (c.email_verification_status IN ('invalid','disposable','spamtrap','disabled','role_only') OR c.email_is_disposable=true OR c.email_is_spamtrap=true))
      OR ('unverified' = ANY(v_email_quality) AND c.email_verified_at IS NULL)
    ))
    AND (v_min_email_confidence IS NULL OR (CASE WHEN (c.enrichment_data->>'emailConfidence') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (c.enrichment_data->>'emailConfidence')::NUMERIC END) >= v_min_email_confidence)
    AND (v_email_type IS NULL OR c.email_type = v_email_type)
    AND (v_has_enrichment_data IS NULL
      OR (v_has_enrichment_data = TRUE AND c.enrichment_data IS NOT NULL AND c.enrichment_data != '{}'::JSONB)
      OR (v_has_enrichment_data = FALSE AND (c.enrichment_data IS NULL OR c.enrichment_data = '{}'::JSONB)))
    AND (v_has_notion_url IS NULL
      OR (v_has_notion_url = TRUE AND c.notion_preview_url IS NOT NULL AND c.notion_preview_url != '')
      OR (v_has_notion_url = FALSE AND (c.notion_preview_url IS NULL OR c.notion_preview_url = '')))
    AND (v_seg_firewall IS NULL
      OR (v_seg_firewall = 'behind' AND c.seg_provider IS NOT NULL)
      OR (v_seg_firewall = 'clear' AND c.seg_provider IS NULL AND c.seg_checked_at IS NOT NULL)
      OR (v_seg_firewall = 'unchecked' AND c.seg_checked_at IS NULL))
    AND (v_ai_analysis_status IS NULL
      OR (v_ai_analysis_status = 'no_data' AND (
            c.ai_analysis_status = 'failed'
            OR ((c.company_website IS NULL OR c.company_website = '')
              AND (c.primary_linkedin_url IS NULL OR c.primary_linkedin_url = ''))))
      OR (v_ai_analysis_status != 'no_data' AND c.ai_analysis_status = v_ai_analysis_status))
    AND (v_signal_types IS NULL OR (c.discovery_metadata->>'signal_type') = ANY(v_signal_types))
    AND (v_signal_subscription_id IS NULL OR c.discovery_metadata->>'signal_subscription_id' = v_signal_subscription_id)
    AND (v_min_discovery_score IS NULL OR c.discovery_score >= v_min_discovery_score)
    AND (v_signal_max_age_days IS NULL
      OR (c.discovery_metadata->>'signal_date')::DATE >= (CURRENT_DATE - v_signal_max_age_days));
END;
$_$;

CREATE OR REPLACE FUNCTION "public"."smart_segment_flat_criteria_to_sql"("p_criteria" "jsonb") RETURNS "text"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO 'public'
    AS $_$
DECLARE
  v_min_employee_count integer; v_max_employee_count integer;
  v_source TEXT; v_status TEXT; v_tags TEXT[];
  v_min_score INTEGER; v_max_score INTEGER;
  v_pipeline_id UUID; v_stage_id UUID; v_owner_user_id UUID;
  v_created_days_ago INTEGER; v_activity_days_ago INTEGER;
  v_has_email BOOLEAN; v_has_linkedin BOOLEAN;
  v_icp_product_id UUID; v_min_icp_score INTEGER; v_max_icp_score INTEGER;
  v_min_dm_score INTEGER; v_max_dm_score INTEGER;
  v_industries TEXT[]; v_company_sizes TEXT[]; v_seniorities TEXT[]; v_departments TEXT[];
  v_countries TEXT[]; v_cities TEXT[]; v_technologies TEXT[];
  v_is_b2b BOOLEAN; v_revenue_models TEXT[];
  v_has_outbound_motion BOOLEAN; v_hiring_sales_roles BOOLEAN; v_runs_ads BOOLEAN;
  v_detected_technologies TEXT[]; v_detected_tech_all BOOLEAN; v_excluded_technologies TEXT[];
  v_custom_questions JSONB; v_custom_fields JSONB;
  v_email_verified BOOLEAN; v_email_quality TEXT[]; v_min_email_confidence INTEGER; v_email_type TEXT;
  v_has_enrichment_data BOOLEAN; v_has_notion_url BOOLEAN; v_seg_firewall TEXT; v_ai_analysis_status TEXT;
  v_signal_types TEXT[]; v_signal_subscription_id TEXT; v_min_discovery_score INTEGER; v_signal_max_age_days INTEGER;
BEGIN
  IF p_criteria IS NULL THEN RETURN 'FALSE'; END IF;

  v_min_employee_count := NULLIF(p_criteria->>'min_employee_count','')::integer;
  v_max_employee_count := NULLIF(p_criteria->>'max_employee_count','')::integer;
  v_source := NULLIF(p_criteria->>'source', '');
  v_status := NULLIF(p_criteria->>'status', '');
  v_min_score := NULLIF(p_criteria->>'min_score', '')::INTEGER;
  v_max_score := NULLIF(p_criteria->>'max_score', '')::INTEGER;
  v_pipeline_id := NULLIF(p_criteria->>'pipeline_id', '')::UUID;
  v_stage_id := NULLIF(p_criteria->>'stage_id', '')::UUID;
  v_owner_user_id := NULLIF(p_criteria->>'owner_user_id', '')::UUID;
  v_created_days_ago := NULLIF(p_criteria->>'created_days_ago', '')::INTEGER;
  v_activity_days_ago := NULLIF(p_criteria->>'activity_days_ago', '')::INTEGER;
  v_has_email := NULLIF(p_criteria->>'has_email', '')::BOOLEAN;
  v_has_linkedin := NULLIF(p_criteria->>'has_linkedin', '')::BOOLEAN;
  v_icp_product_id := NULLIF(p_criteria->>'icp_product_id', '')::UUID;
  v_min_icp_score := NULLIF(p_criteria->>'min_icp_score', '')::INTEGER;
  v_max_icp_score := NULLIF(p_criteria->>'max_icp_score', '')::INTEGER;
  v_min_dm_score := NULLIF(p_criteria->>'min_dm_score', '')::INTEGER;
  v_max_dm_score := NULLIF(p_criteria->>'max_dm_score', '')::INTEGER;
  v_is_b2b := NULLIF(p_criteria->>'is_b2b', '')::BOOLEAN;
  v_has_outbound_motion := NULLIF(p_criteria->>'has_outbound_motion', '')::BOOLEAN;
  v_hiring_sales_roles := NULLIF(p_criteria->>'hiring_sales_roles', '')::BOOLEAN;
  v_runs_ads := NULLIF(p_criteria->>'runs_ads', '')::BOOLEAN;
  v_detected_tech_all := NULLIF(p_criteria->>'detected_tech_match_all', '')::BOOLEAN;
  v_email_verified := NULLIF(p_criteria->>'email_verified', '')::BOOLEAN;
  v_min_email_confidence := NULLIF(p_criteria->>'min_email_confidence', '')::INTEGER;
  v_email_type := NULLIF(p_criteria->>'email_type', '');
  v_has_enrichment_data := NULLIF(p_criteria->>'has_enrichment_data', '')::BOOLEAN;
  v_has_notion_url := NULLIF(p_criteria->>'has_notion_url', '')::BOOLEAN;
  v_seg_firewall := NULLIF(p_criteria->>'seg_firewall', '');
  v_ai_analysis_status := NULLIF(p_criteria->>'ai_analysis_status', '');
  v_signal_subscription_id := NULLIF(p_criteria->>'signal_subscription_id', '');
  v_min_discovery_score := NULLIF(p_criteria->>'min_discovery_score', '')::INTEGER;
  v_signal_max_age_days := NULLIF(p_criteria->>'signal_max_age_days', '')::INTEGER;

  IF v_ai_analysis_status IS NOT NULL
    AND v_ai_analysis_status NOT IN ('not_analyzed','analyzing','analyzed','failed','no_data')
  THEN v_ai_analysis_status := NULL; END IF;

  IF jsonb_typeof(p_criteria->'tags') = 'array' AND jsonb_array_length(p_criteria->'tags') > 0 THEN
    SELECT ARRAY(SELECT jsonb_array_elements_text(p_criteria->'tags')) INTO v_tags;
  END IF;
  IF jsonb_typeof(p_criteria->'industries') = 'array' AND jsonb_array_length(p_criteria->'industries') > 0 THEN
    SELECT ARRAY(SELECT LOWER(jsonb_array_elements_text(p_criteria->'industries'))) INTO v_industries;
  END IF;
  IF jsonb_typeof(p_criteria->'company_sizes') = 'array' AND jsonb_array_length(p_criteria->'company_sizes') > 0 THEN
    SELECT ARRAY(SELECT LOWER(jsonb_array_elements_text(p_criteria->'company_sizes'))) INTO v_company_sizes;
  END IF;
  IF jsonb_typeof(p_criteria->'seniorities') = 'array' AND jsonb_array_length(p_criteria->'seniorities') > 0 THEN
    SELECT ARRAY(SELECT LOWER(jsonb_array_elements_text(p_criteria->'seniorities'))) INTO v_seniorities;
  END IF;
  IF jsonb_typeof(p_criteria->'departments') = 'array' AND jsonb_array_length(p_criteria->'departments') > 0 THEN
    SELECT ARRAY(SELECT LOWER(jsonb_array_elements_text(p_criteria->'departments'))) INTO v_departments;
  END IF;
  IF jsonb_typeof(p_criteria->'countries') = 'array' AND jsonb_array_length(p_criteria->'countries') > 0 THEN
    SELECT ARRAY(SELECT LOWER(jsonb_array_elements_text(p_criteria->'countries'))) INTO v_countries;
  END IF;
  IF jsonb_typeof(p_criteria->'cities') = 'array' AND jsonb_array_length(p_criteria->'cities') > 0 THEN
    SELECT ARRAY(SELECT LOWER(jsonb_array_elements_text(p_criteria->'cities'))) INTO v_cities;
  END IF;
  IF jsonb_typeof(p_criteria->'technologies') = 'array' AND jsonb_array_length(p_criteria->'technologies') > 0 THEN
    SELECT ARRAY(SELECT jsonb_array_elements_text(p_criteria->'technologies')) INTO v_technologies;
  END IF;
  IF jsonb_typeof(p_criteria->'revenue_models') = 'array' AND jsonb_array_length(p_criteria->'revenue_models') > 0 THEN
    SELECT ARRAY(SELECT LOWER(jsonb_array_elements_text(p_criteria->'revenue_models'))) INTO v_revenue_models;
  END IF;
  IF jsonb_typeof(p_criteria->'detected_technologies') = 'array' AND jsonb_array_length(p_criteria->'detected_technologies') > 0 THEN
    SELECT ARRAY(SELECT jsonb_array_elements_text(p_criteria->'detected_technologies')) INTO v_detected_technologies;
  END IF;
  IF jsonb_typeof(p_criteria->'excluded_technologies') = 'array' AND jsonb_array_length(p_criteria->'excluded_technologies') > 0 THEN
    SELECT ARRAY(SELECT jsonb_array_elements_text(p_criteria->'excluded_technologies')) INTO v_excluded_technologies;
  END IF;
  IF jsonb_typeof(p_criteria->'email_quality') = 'array' AND jsonb_array_length(p_criteria->'email_quality') > 0 THEN
    SELECT ARRAY(SELECT jsonb_array_elements_text(p_criteria->'email_quality')) INTO v_email_quality;
  END IF;
  IF jsonb_typeof(p_criteria->'signal_types') = 'array' AND jsonb_array_length(p_criteria->'signal_types') > 0 THEN
    SELECT ARRAY(SELECT jsonb_array_elements_text(p_criteria->'signal_types')) INTO v_signal_types;
  END IF;
  IF jsonb_typeof(p_criteria->'custom_questions') = 'array' AND jsonb_array_length(p_criteria->'custom_questions') > 0 THEN
    v_custom_questions := p_criteria->'custom_questions';
  END IF;
  IF jsonb_typeof(p_criteria->'custom_field_conditions') = 'array' AND jsonb_array_length(p_criteria->'custom_field_conditions') > 0 THEN
    v_custom_fields := p_criteria->'custom_field_conditions';
  END IF;

  RETURN format($predicate$
(%3$L::text IS NULL OR c.source = %3$L::text)
    AND (%4$L::text IS NULL OR c.status = %4$L::text)
    AND (%5$L::text[] IS NULL OR c.tags && %5$L::text[])
    AND (%6$L::integer IS NULL OR c.lead_score >= %6$L::integer)
    AND (%7$L::integer IS NULL OR c.lead_score <= %7$L::integer)
    AND (%8$L::uuid IS NULL OR c.pipeline_id = %8$L::uuid)
    AND (%9$L::uuid IS NULL OR c.stage_id = %9$L::uuid)
    AND (%10$L::uuid IS NULL OR c.owner_user_id = %10$L::uuid)
    AND (%11$L::integer IS NULL OR c.created_at >= (NOW() - (%11$L::integer || ' days')::INTERVAL))
    AND (%12$L::integer IS NULL OR c.last_activity_at >= (NOW() - (%12$L::integer || ' days')::INTERVAL))
    AND (%13$L::boolean IS NULL
      OR (%13$L::boolean = TRUE AND c.primary_email IS NOT NULL AND c.primary_email != '')
      OR (%13$L::boolean = FALSE AND (c.primary_email IS NULL OR c.primary_email = '')))
    AND (%14$L::boolean IS NULL
      OR (%14$L::boolean = TRUE AND c.primary_linkedin_url IS NOT NULL AND c.primary_linkedin_url != '')
      OR (%14$L::boolean = FALSE AND (c.primary_linkedin_url IS NULL OR c.primary_linkedin_url = '')))
    AND (%15$L::uuid IS NULL OR EXISTS (
      SELECT 1 FROM public.contact_product_scores cps
      WHERE cps.contact_id = c.id
        AND cps.product_id = %15$L::uuid
        AND (%16$L::integer IS NULL OR cps.icp_score >= %16$L::integer)
        AND (%17$L::integer IS NULL OR cps.icp_score <= %17$L::integer)
        AND (%18$L::integer IS NULL OR cps.decision_maker_score >= %18$L::integer)
        AND (%19$L::integer IS NULL OR cps.decision_maker_score <= %19$L::integer)
    ))
    AND (%20$L::text[] IS NULL OR LOWER(c.enrichment_data->'company'->>'industry') = ANY(%20$L::text[]))
    AND (%21$L::text[] IS NULL OR public.crm_company_size_matches(c.company_employee_count,c.company_employee_range,c.enrichment_data->'company'->>'size',%21$L::text[]))
    AND (%22$L::text[] IS NULL OR LOWER(c.enrichment_data->>'seniority') = ANY(%22$L::text[]))
    AND (%23$L::text[] IS NULL OR LOWER(c.enrichment_data->>'department') = ANY(%23$L::text[]))
    AND (%24$L::text[] IS NULL OR LOWER(c.country) = ANY(%24$L::text[]))
    AND (%25$L::text[] IS NULL OR LOWER(c.city) = ANY(%25$L::text[]))
    AND (%26$L::text[] IS NULL OR (c.enrichment_data->'company'->'technologies') @> to_jsonb(%26$L::text[]))
    AND (%27$L::boolean IS NULL OR lower(c.enrichment_data->>'is_b2b') = (%27$L::boolean)::text)
    AND (%28$L::text[] IS NULL OR LOWER(c.enrichment_data->>'revenue_model') = ANY(%28$L::text[]))
    AND (%29$L::boolean IS NULL OR lower(c.enrichment_data->>'has_outbound_motion') = (%29$L::boolean)::text)
    AND (%30$L::boolean IS NULL OR lower(c.enrichment_data->>'hiring_sales_roles') = (%30$L::boolean)::text)
    AND (%31$L::boolean IS NULL OR lower(c.enrichment_data->'detected_technologies'->>'runs_paid_ads') = (%31$L::boolean)::text)
    AND (%32$L::text[] IS NULL OR (
      CASE WHEN %33$L::boolean
        THEN (c.enrichment_data->'detected_technologies'->'all') ?& %32$L::text[]
        ELSE (c.enrichment_data->'detected_technologies'->'all') ?| %32$L::text[]
      END))
    AND (%34$L::text[] IS NULL OR NOT (COALESCE(c.enrichment_data->'detected_technologies'->'all', '[]'::jsonb) ?| %34$L::text[]))
    AND (%35$L::jsonb IS NULL OR NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(%35$L::jsonb) cond
      WHERE NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(COALESCE(c.enrichment_data->'custom_analysis', '[]'::jsonb)) e
        WHERE e->>'question' = cond->>'question'
          AND COALESCE(TRIM(e->>'answer'), '') <> ''
          AND (NULLIF(cond->>'minScore','') IS NULL OR ((e->>'score') ~ '^-?[0-9]+(\.[0-9]+)?$' AND (e->>'score')::NUMERIC >= (cond->>'minScore')::NUMERIC))
      )
    ))
    AND (%36$L::jsonb IS NULL OR NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(%36$L::jsonb) cond
      WHERE NOT (
        CASE cond->>'operator'
          WHEN 'has_value' THEN c.custom_fields ? (cond->>'fieldKey') AND c.custom_fields->>(cond->>'fieldKey') IS DISTINCT FROM ''
          WHEN 'is_empty' THEN (NOT (c.custom_fields ? (cond->>'fieldKey'))) OR c.custom_fields->>(cond->>'fieldKey') = ''
          WHEN 'equals' THEN c.custom_fields @> jsonb_build_object(cond->>'fieldKey', cond->>'value')
          WHEN 'contains' THEN c.custom_fields ? (cond->>'fieldKey') AND c.custom_fields->>(cond->>'fieldKey') ILIKE '%%' || (cond->>'value') || '%%'
          ELSE TRUE
        END
      )
    ))
    AND (%37$L::boolean IS NULL OR lower(c.enrichment_data->>'emailVerified') = (%37$L::boolean)::text)
    AND (%38$L::text[] IS NULL OR (
      ('clean' = ANY(%38$L::text[]) AND c.email_verified_at IS NOT NULL AND c.email_verification_status = 'valid'
        AND COALESCE(c.email_is_catch_all,false)=false AND COALESCE(c.email_is_role,false)=false AND COALESCE(c.email_is_free,false)=false
        AND COALESCE(c.email_is_disposable,false)=false AND COALESCE(c.email_is_spamtrap,false)=false)
      OR ('risky' = ANY(%38$L::text[]) AND c.email_verified_at IS NOT NULL AND
        (c.email_verification_status='catch_all' OR c.email_is_catch_all=true OR c.email_is_role=true OR c.email_is_free=true)
        AND COALESCE(c.email_is_disposable,false)=false AND COALESCE(c.email_is_spamtrap,false)=false)
      OR ('failed' = ANY(%38$L::text[]) AND c.email_verified_at IS NOT NULL AND
        (c.email_verification_status IN ('invalid','disposable','spamtrap','disabled','role_only') OR c.email_is_disposable=true OR c.email_is_spamtrap=true))
      OR ('unverified' = ANY(%38$L::text[]) AND c.email_verified_at IS NULL)
    ))
    AND (%39$L::integer IS NULL OR (CASE WHEN (c.enrichment_data->>'emailConfidence') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (c.enrichment_data->>'emailConfidence')::NUMERIC END) >= %39$L::integer)
    AND (%40$L::text IS NULL OR c.email_type = %40$L::text)
    AND (%41$L::boolean IS NULL
      OR (%41$L::boolean = TRUE AND c.enrichment_data IS NOT NULL AND c.enrichment_data != '{}'::JSONB)
      OR (%41$L::boolean = FALSE AND (c.enrichment_data IS NULL OR c.enrichment_data = '{}'::JSONB)))
    AND (%42$L::boolean IS NULL
      OR (%42$L::boolean = TRUE AND c.notion_preview_url IS NOT NULL AND c.notion_preview_url != '')
      OR (%42$L::boolean = FALSE AND (c.notion_preview_url IS NULL OR c.notion_preview_url = '')))
    AND (%43$L::text IS NULL
      OR (%43$L::text = 'behind' AND c.seg_provider IS NOT NULL)
      OR (%43$L::text = 'clear' AND c.seg_provider IS NULL AND c.seg_checked_at IS NOT NULL)
      OR (%43$L::text = 'unchecked' AND c.seg_checked_at IS NULL))
    AND (%44$L::text IS NULL
      OR (%44$L::text = 'no_data' AND (
            c.ai_analysis_status = 'failed'
            OR ((c.company_website IS NULL OR c.company_website = '')
              AND (c.primary_linkedin_url IS NULL OR c.primary_linkedin_url = ''))))
      OR (%44$L::text != 'no_data' AND c.ai_analysis_status = %44$L::text))
    AND (%45$L::text[] IS NULL OR (c.discovery_metadata->>'signal_type') = ANY(%45$L::text[]))
    AND (%46$L::text IS NULL OR c.discovery_metadata->>'signal_subscription_id' = %46$L::text)
    AND (%47$L::integer IS NULL OR c.discovery_score >= %47$L::integer)
    AND (%48$L::integer IS NULL
      OR (c.discovery_metadata->>'signal_date')::DATE >= (CURRENT_DATE - %48$L::integer))
    AND (%1$L::integer IS NULL OR c.company_employee_count >= %1$L::integer)
    AND (%2$L::integer IS NULL OR c.company_employee_count <= %2$L::integer)
$predicate$,
    v_min_employee_count,
    v_max_employee_count,
    v_source,
    v_status,
    v_tags,
    v_min_score,
    v_max_score,
    v_pipeline_id,
    v_stage_id,
    v_owner_user_id,
    v_created_days_ago,
    v_activity_days_ago,
    v_has_email,
    v_has_linkedin,
    v_icp_product_id,
    v_min_icp_score,
    v_max_icp_score,
    v_min_dm_score,
    v_max_dm_score,
    v_industries,
    v_company_sizes,
    v_seniorities,
    v_departments,
    v_countries,
    v_cities,
    v_technologies,
    v_is_b2b,
    v_revenue_models,
    v_has_outbound_motion,
    v_hiring_sales_roles,
    v_runs_ads,
    v_detected_technologies,
    v_detected_tech_all,
    v_excluded_technologies,
    v_custom_questions,
    v_custom_fields,
    v_email_verified,
    v_email_quality,
    v_min_email_confidence,
    v_email_type,
    v_has_enrichment_data,
    v_has_notion_url,
    v_seg_firewall,
    v_ai_analysis_status,
    v_signal_types,
    v_signal_subscription_id,
    v_min_discovery_score,
    v_signal_max_age_days
  );
END;
$_$;

CREATE OR REPLACE FUNCTION "public"."start_campaign_for_people"("p_campaign_id" "uuid", "p_contact_ids" "uuid"[] DEFAULT NULL::"uuid"[], "p_list_id" "uuid" DEFAULT NULL::"uuid", "p_follow" boolean DEFAULT false) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_org uuid;
  v_lists uuid[];
  v_ids uuid[];
  v_seg_total integer;
  v_sampled boolean := false;
  v_started integer := 0;
  v_reasons jsonb := '{}'::jsonb;
  v_total integer := 0;
BEGIN
  SELECT lc.organization_id INTO v_org FROM public.linkedin_campaigns lc WHERE lc.id = p_campaign_id;
  IF v_org IS NULL THEN
    RAISE EXCEPTION 'Automation not found' USING ERRCODE = 'P0002';
  END IF;
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND public.get_user_org_role(auth.uid(), v_org) IS NULL THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_list_id IS NOT NULL THEN
    SELECT sp.ids, sp.total, sp.sampled INTO v_ids, v_seg_total, v_sampled
    FROM public.automation_segment_people(v_org, p_list_id, 25000) sp;
    IF v_sampled AND NOT p_follow THEN
      RAISE EXCEPTION 'This segment has % people. Start it for everyone who joins, so it runs in the background.', v_seg_total
        USING ERRCODE = '22023';
    END IF;
  ELSE
    IF cardinality(COALESCE(p_contact_ids, '{}'::uuid[])) > 25000 THEN
      RAISE EXCEPTION 'Too many people at once. Save them as a segment, then start the automation on the segment.' USING ERRCODE = '22023';
    END IF;
    v_ids := COALESCE(p_contact_ids, '{}'::uuid[]);
  END IF;
  IF p_follow AND p_list_id IS NOT NULL THEN
    UPDATE public.linkedin_campaigns lc
    SET lead_list_ids = ARRAY(SELECT DISTINCT u FROM unnest(COALESCE(lc.lead_list_ids, '{}'::uuid[]) || p_list_id) u),
        lead_list_id = COALESCE(lc.lead_list_id, p_list_id),
        auto_enroll_new_members = true,
        needs_lead_init = CASE WHEN v_sampled THEN true ELSE lc.needs_lead_init END,
        updated_at = now()
    WHERE lc.id = p_campaign_id;
  END IF;
  IF v_sampled THEN
    RETURN jsonb_build_object('started', 0, 'total', v_seg_total, 'reasons', '{}'::jsonb, 'following', true, 'queued', true);
  END IF;
  SELECT COALESCE(NULLIF(lc.lead_list_ids, '{}'::uuid[]),
                  CASE WHEN lc.lead_list_id IS NOT NULL THEN ARRAY[lc.lead_list_id] ELSE '{}'::uuid[] END)
    INTO v_lists
  FROM public.linkedin_campaigns lc WHERE lc.id = p_campaign_id;
  WITH r AS MATERIALIZED (
    SELECT * FROM public.automation_campaign_skip_reasons(
      p_campaign_id, v_ids,
      CASE WHEN p_list_id IS NOT NULL THEN ARRAY(SELECT DISTINCT u FROM unnest(v_lists || p_list_id) u) END)
  ),
  ins AS (
    INSERT INTO public.campaign_lead_progress (
      campaign_id, contact_id, status, current_node_id, next_action_at,
      variation_index, is_test_contact, created_at, updated_at
    )
    SELECT p_campaign_id, r.contact_id, 'pending', NULL, now(),
           (row_number() OVER (ORDER BY r.contact_id) % 2)::integer, false, now(), now()
    FROM r
    WHERE r.reason IS NULL
    ON CONFLICT (campaign_id, contact_id) WHERE is_test_contact = false DO NOTHING
    RETURNING 1
  )
  SELECT (SELECT count(*) FROM ins)::integer,
         (SELECT count(*) FROM r)::integer,
         (SELECT COALESCE(jsonb_object_agg(g.reason, g.n), '{}'::jsonb)
            FROM (SELECT r.reason, count(*) AS n FROM r WHERE r.reason IS NOT NULL GROUP BY r.reason) g)
    INTO v_started, v_total, v_reasons;
  RETURN jsonb_build_object('started', v_started, 'total', v_total, 'reasons', v_reasons,
                            'following', p_follow AND p_list_id IS NOT NULL, 'queued', false);
END;
$$;

ALTER FUNCTION "public"."start_campaign_for_people"("p_campaign_id" "uuid", "p_contact_ids" "uuid"[], "p_list_id" "uuid", "p_follow" boolean) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."start_http_table_import"("p_organization_id" "uuid", "p_created_by" "uuid", "p_name" "text", "p_origin" "text", "p_config" "jsonb", "p_max_rows" integer, "p_fields" "text"[]) RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_list_id uuid;
  v_job_id uuid;
BEGIN
  IF p_max_rows NOT BETWEEN 1 AND 50000 THEN
    RAISE EXCEPTION 'Choose a row limit between 1 and 50000.';
  END IF;

  INSERT INTO public.lead_lists (organization_id, name, source_type, source_config, lead_count, created_by)
  VALUES (p_organization_id, p_name, 'table', jsonb_build_object('kind', 'http_import', 'origin', p_origin), 0, p_created_by)
  RETURNING id INTO v_list_id;

  INSERT INTO public.table_import_jobs (organization_id, list_id, source, max_rows, created_by)
  VALUES (p_organization_id, v_list_id, 'http_api', p_max_rows, p_created_by)
  RETURNING id INTO v_job_id;

  INSERT INTO public.table_http_import_states (job_id, config, selected_fields)
  VALUES (v_job_id, p_config, p_fields);

  RETURN jsonb_build_object('list_id', v_list_id, 'job_id', v_job_id);
END;
$$;

ALTER FUNCTION "public"."start_http_table_import"("p_organization_id" "uuid", "p_created_by" "uuid", "p_name" "text", "p_origin" "text", "p_config" "jsonb", "p_max_rows" integer, "p_fields" "text"[]) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."strip_html_to_text"("html" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    AS $$
  SELECT NULLIF(TRIM(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(
            regexp_replace(
              regexp_replace(
                regexp_replace(
                  regexp_replace(
                    regexp_replace(
                      regexp_replace(
                        regexp_replace(
                          regexp_replace(
                            regexp_replace(html,
                              '<(style|head|script|title)[^>]*>.*?<\/\1>', '', 'gis'),
                            '<br\s*/?>', ' ', 'gi'),
                          '</?(p|div|li|tr|h[1-6]|blockquote)(\s[^>]*)?>', ' ', 'gi'),
                        '<[^>]*>', '', 'g'),
                      '&amp;', '&', 'gi'),
                    '&lt;', '<', 'gi'),
                  '&gt;', '>', 'gi'),
                '&quot;', '"', 'gi'),
              '&#0?39;|&apos;', '''', 'gi'),
            '&nbsp;', ' ', 'gi'),
          E'=\\r?\\n', '', 'g'),
        '=C2=A0', ' ', 'gi'),
      '\s+', ' ', 'g')
  ), '');
$$;

CREATE OR REPLACE FUNCTION "public"."sync_lead_to_crm"("p_lead_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_lead         unipile_leads%ROWTYPE;
  v_provider     text;
  v_channel      text;
  v_contact_id   uuid;
  v_first_name   text;
  v_last_name    text;
  v_display_name text;
  v_linkedin_url text;
  v_ig_url       text;
BEGIN
  SELECT * INTO v_lead FROM unipile_leads WHERE id = p_lead_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF v_lead.crm_contact_id IS NOT NULL THEN
    RETURN v_lead.crm_contact_id;
  END IF;

  SELECT p.provider INTO v_provider
    FROM unipile_monitored_posts p
   WHERE p.id = v_lead.post_id;

  v_channel := CASE upper(coalesce(v_provider, 'LINKEDIN'))
    WHEN 'INSTAGRAM' THEN 'instagram'
    ELSE 'linkedin'
  END;

  -- 1. Try existing CRM identity by (organization_id, channel, platform_user_id)
  IF v_lead.commenter_id IS NOT NULL AND btrim(v_lead.commenter_id) <> '' THEN
    SELECT contact_id INTO v_contact_id
      FROM crm_contact_identities
     WHERE organization_id = v_lead.organization_id
       AND channel = v_channel
       AND platform_user_id = v_lead.commenter_id
     LIMIT 1;
  END IF;

  -- Normalize profile URLs
  IF v_channel = 'linkedin' THEN
    v_linkedin_url := nullif(rtrim(btrim(coalesce(v_lead.commenter_profile_url, '')), '/'), '');
    IF v_linkedin_url IS NULL AND v_lead.commenter_public_identifier IS NOT NULL AND btrim(v_lead.commenter_public_identifier) <> '' THEN
      v_linkedin_url := 'https://www.linkedin.com/in/' || btrim(v_lead.commenter_public_identifier);
    END IF;
  ELSIF v_channel = 'instagram' THEN
    v_ig_url := nullif(btrim(coalesce(v_lead.commenter_profile_url, '')), '');
  END IF;

  -- 2. Try existing CRM contact by primary_linkedin_url
  IF v_contact_id IS NULL AND v_linkedin_url IS NOT NULL THEN
    SELECT id INTO v_contact_id
      FROM crm_contacts
     WHERE organization_id = v_lead.organization_id
       AND primary_linkedin_url = v_linkedin_url
     LIMIT 1;
  END IF;

  -- 3. Create CRM contact if still missing
  IF v_contact_id IS NULL THEN
    v_display_name := nullif(btrim(coalesce(v_lead.commenter_name, '')), '');
    IF v_display_name IS NOT NULL THEN
      v_first_name := split_part(v_display_name, ' ', 1);
      v_last_name  := nullif(btrim(substring(v_display_name FROM length(v_first_name) + 2)), '');
    END IF;

    IF v_linkedin_url IS NOT NULL THEN
      INSERT INTO crm_contacts (
        organization_id, display_name, first_name, last_name,
        primary_linkedin_url, avatar_url, job_title,
        source, source_campaign_id, is_linkedin_connection
      ) VALUES (
        v_lead.organization_id, coalesce(v_display_name, 'Unknown'), v_first_name, v_last_name,
        v_linkedin_url, v_lead.commenter_avatar_url, v_lead.commenter_headline,
        'lead_magnet', v_lead.campaign_id, coalesce(v_lead.is_connected, false)
      )
      ON CONFLICT (organization_id, primary_linkedin_url) DO UPDATE
        SET display_name = coalesce(nullif(crm_contacts.display_name, ''), EXCLUDED.display_name),
            job_title = coalesce(crm_contacts.job_title, EXCLUDED.job_title),
            avatar_url = coalesce(crm_contacts.avatar_url, EXCLUDED.avatar_url),
            is_linkedin_connection = crm_contacts.is_linkedin_connection OR EXCLUDED.is_linkedin_connection,
            updated_at = now()
      RETURNING id INTO v_contact_id;
    ELSE
      INSERT INTO crm_contacts (
        organization_id, display_name, first_name, last_name,
        instagram_url, avatar_url, job_title,
        source, source_campaign_id, is_linkedin_connection
      ) VALUES (
        v_lead.organization_id, coalesce(v_display_name, 'Unknown'), v_first_name, v_last_name,
        v_ig_url, v_lead.commenter_avatar_url, v_lead.commenter_headline,
        'lead_magnet', v_lead.campaign_id, coalesce(v_lead.is_connected, false)
      )
      RETURNING id INTO v_contact_id;
    END IF;
  END IF;

  -- 4. Link identity so future lookups & connection checks match
  IF v_contact_id IS NOT NULL AND v_lead.commenter_id IS NOT NULL AND btrim(v_lead.commenter_id) <> '' THEN
    INSERT INTO crm_contact_identities (
      organization_id, contact_id, channel, platform_user_id,
      platform_username, platform_profile_url, platform_avatar_url, is_primary
    ) VALUES (
      v_lead.organization_id, v_contact_id, v_channel, v_lead.commenter_id,
      v_lead.commenter_public_identifier, coalesce(v_linkedin_url, v_ig_url), v_lead.commenter_avatar_url, true
    )
    ON CONFLICT (organization_id, channel, platform_user_id) DO NOTHING;
  END IF;

  -- 5. Stamp crm_contact_id onto unipile_leads
  IF v_contact_id IS NOT NULL THEN
    UPDATE unipile_leads
       SET crm_contact_id = v_contact_id
     WHERE id = p_lead_id
       AND crm_contact_id IS NULL;
  END IF;

  RETURN v_contact_id;
END $$;

ALTER FUNCTION "public"."sync_lead_to_crm"("p_lead_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."sync_library_signal_table"("p_table" "uuid") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_list  lead_lists%ROWTYPE;
  v_cfg   jsonb;
  v_from  timestamptz;
  v_now   timestamptz := now();
  v_added integer;
BEGIN
  SELECT * INTO v_list FROM lead_lists
  WHERE id = p_table AND source_type = 'table' AND source_config->>'kind' = 'signal_library'
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;
  v_cfg := v_list.source_config;
  v_from := coalesce((v_cfg->>'synced_through')::timestamptz, '-infinity'::timestamptz);

  INSERT INTO list_rows (list_id, organization_id, data, dedupe_key)
  SELECT v_list.id, v_list.organization_id, library_signal_row_data(s, pc), 'pub:' || s.id
  FROM public_signals s
  LEFT JOIN public_signal_companies pc ON pc.company_key = lower(s.company_name)
  WHERE s.published
    AND s.updated_at > v_from
    AND s.signal_date >= v_list.created_at::date - coalesce((v_cfg->>'since_days')::int, 30)
    AND library_signal_matches(v_cfg, s, pc)
  ORDER BY s.signal_date DESC
  LIMIT 5000
  ON CONFLICT (list_id, dedupe_key) DO NOTHING;
  GET DIAGNOSTICS v_added = ROW_COUNT;

  UPDATE lead_lists
     SET source_config = source_config || jsonb_build_object('synced_through', v_now, 'last_added', v_added)
   WHERE id = v_list.id;
  RETURN v_added;
END;
$$;

ALTER FUNCTION "public"."sync_library_signal_table"("p_table" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."sync_library_signal_tables"() RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  t record;
  n integer := 0;
BEGIN
  FOR t IN
    SELECT id FROM lead_lists
    WHERE source_type = 'table'
      AND source_config->>'kind' = 'signal_library'
      AND coalesce(status, 'active') <> 'archived'
      AND coalesce((source_config->>'paused')::boolean, false) = false
  LOOP
    BEGIN
      n := n + sync_library_signal_table(t.id);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'sync_library_signal_table % failed: %', t.id, SQLERRM;
    END;
  END LOOP;
  RETURN n;
END;
$$;

ALTER FUNCTION "public"."sync_library_signal_tables"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."table_http_identity_hash"("p_value" "jsonb") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE STRICT
    SET "search_path" TO ''
    AS $$
  SELECT CASE WHEN jsonb_typeof(p_value) IN ('number','boolean')
    OR (jsonb_typeof(p_value) = 'string' AND btrim(p_value #>> '{}') <> '')
    THEN encode(sha256(convert_to(p_value::text, 'UTF8')), 'hex') END
$$;

ALTER FUNCTION "public"."table_http_identity_hash"("p_value" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."table_outreach_destination"("p_org" "uuid", "p_list" "uuid", "p_kind" "text", "p_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $_$
DECLARE target record; connected boolean := false; no_static_list boolean := false;
BEGIN
  IF p_kind = 'sequence' THEN
    SELECT id, name, status, agent_profile_id, autopilot_config, lead_list_id, lead_list_ids, auto_enroll_new_members, steps
      INTO target FROM public.email_sequences WHERE id=p_id AND organization_id=p_org;
    IF NOT FOUND THEN RAISE EXCEPTION 'Sequence not found'; END IF;
    IF EXISTS (SELECT 1 FROM
      (SELECT step FROM jsonb_array_elements(CASE WHEN jsonb_typeof(target.steps::jsonb)='array' THEN target.steps::jsonb ELSE '[]'::jsonb END)
        WITH ORDINALITY AS s(step, ord) ORDER BY CASE WHEN step->>'order' ~ '^[0-9]{1,6}$' THEN (step->>'order')::int ELSE ord END LIMIT 1) first_step
      WHERE coalesce(first_step.step->>'type','email') <> 'email') THEN
      RAISE EXCEPTION 'Pick a sequence that starts with email';
    END IF;
    IF target.auto_enroll_new_members THEN
      SELECT EXISTS(SELECT 1 FROM public.lead_lists l WHERE l.organization_id=p_org
        AND (l.id=target.lead_list_id OR l.id=ANY(target.lead_list_ids))
        AND (l.id=p_list OR l.source_config->>'table_id'=p_list::text)) INTO connected;
    END IF;
  ELSIF p_kind = 'campaign' THEN
    SELECT id,name,status,agent_profile_id,autopilot_config,lead_list_id,lead_list_ids
      INTO target FROM public.linkedin_campaigns WHERE id=p_id AND organization_id=p_org;
    IF NOT FOUND THEN RAISE EXCEPTION 'Campaign not found'; END IF;
    SELECT EXISTS(SELECT 1 FROM public.lead_lists l WHERE l.organization_id=p_org
      AND (l.id=target.lead_list_id OR l.id=ANY(target.lead_list_ids))
      AND (l.id=p_list OR l.source_config->>'table_id'=p_list::text)) INTO connected;
    SELECT NOT EXISTS(SELECT 1 FROM public.lead_lists l WHERE l.organization_id=p_org
      AND l.id=ANY(CASE WHEN cardinality(target.lead_list_ids)>0 THEN target.lead_list_ids ELSE ARRAY[target.lead_list_id] END)
      AND NOT coalesce(l.is_smart,false) AND l.source_type NOT IN ('smart','table')
      AND l.status IS DISTINCT FROM 'archived') INTO no_static_list;
  ELSE
    RAISE EXCEPTION 'Pick an email sequence or campaign';
  END IF;
  RETURN jsonb_build_object('name',target.name,'status',target.status,'already_connected',connected,
    'blocked_reason',CASE WHEN connected THEN 'This destination is already fed by this Table.'
      WHEN target.status IS DISTINCT FROM 'active' THEN 'The destination is not active.'
      WHEN no_static_list THEN 'This campaign needs a static lead list before it can accept routed contacts.' END);
END $_$;

ALTER FUNCTION "public"."table_outreach_destination"("p_org" "uuid", "p_list" "uuid", "p_kind" "text", "p_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."table_outreach_rows"("p_org" "uuid", "p_list" "uuid", "p_column" "uuid", "p_cursor" bigint, "p_max" bigint, "p_limit" integer, "p_scope" "text") RETURNS TABLE("id" bigint, "data" "jsonb", "cell_meta" "jsonb", "contact_id" "uuid")
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $_$
DECLARE route record; cutoff bigint;
BEGIN
  SELECT key,config INTO route FROM public.list_columns WHERE list_id=p_list AND organization_id=p_org AND list_columns.id=p_column
    AND config ? 'outreach_route' AND config->>'auto_run'='true';
  IF NOT FOUND THEN RETURN; END IF;
  cutoff := (route.config->'outreach_route'->>'cutoff')::bigint;
  IF p_scope IS NULL OR p_cursor IS NULL OR p_max IS NULL OR cutoff IS NULL OR
     NOT ((p_scope='future' AND p_cursor>=cutoff) OR (p_scope='existing' AND p_max<=cutoff)) THEN
     RAISE EXCEPTION 'Invalid outreach run scope';
  END IF;
  RETURN QUERY EXECUTE format('SELECT id,data,cell_meta,contact_id FROM public.list_rows
    WHERE organization_id=$1 AND list_id=$2 AND id>$3 AND id<=$4 AND cell_meta->($5::text) IS NULL AND %s
    ORDER BY id LIMIT $6',
    public.table_outreach_where(route.config->'outreach_route'->>'kind',route.config->'mapping',route.config->'run_if'->'filters'))
  USING p_org,p_list,p_cursor,p_max,route.key,greatest(1,least(100,p_limit));
END $_$;

ALTER FUNCTION "public"."table_outreach_rows"("p_org" "uuid", "p_list" "uuid", "p_column" "uuid", "p_cursor" bigint, "p_max" bigint, "p_limit" integer, "p_scope" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."table_outreach_where"("p_kind" "text", "p_mapping" "jsonb", "p_filters" "jsonb") RETURNS "text"
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $_$
DECLARE
  identity_key text := p_mapping->>(CASE WHEN p_kind='sequence' THEN 'primary_email' ELSE 'primary_linkedin_url' END);
  f jsonb; numeric_op text; clause text;
BEGIN
  IF identity_key IS NULL OR identity_key !~ '^[a-z0-9_]+$' THEN RAISE EXCEPTION 'Invalid identity column'; END IF;
  SELECT public.list_rows_filter_sql(jsonb_build_object('filters',coalesce(jsonb_agg(value),'[]'::jsonb)))
    INTO clause FROM jsonb_array_elements(p_filters) WHERE value->>'op' NOT IN ('gte','lte');
  clause := clause || format(' AND btrim(data->>%L) ~* %L', identity_key,
    CASE WHEN p_kind='sequence' THEN '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' ELSE 'linkedin[.]com/(in|pub)/' END);
  FOR f IN SELECT value FROM jsonb_array_elements(p_filters) WHERE value->>'op' IN ('gte','lte') LOOP
    numeric_op := CASE WHEN f->>'op'='gte' THEN '>=' ELSE '<=' END;
    IF f->>'key' IS NULL OR f->>'key' !~ '^[a-z0-9_]+$' OR f->>'value' IS NULL
      OR btrim(f->>'value') !~ '^-?[0-9]{1,14}([.][0-9]{1,10})?$' THEN RAISE EXCEPTION 'Invalid numeric condition'; END IF;
    clause := clause || format(' AND (CASE WHEN btrim(data->>%1$L) ~ %2$L THEN btrim(data->>%1$L)::numeric END) %3$s %4$L::numeric',
      f->>'key','^-?[0-9]{1,14}([.][0-9]{1,10})?$',numeric_op,btrim(f->>'value'));
  END LOOP;
  RETURN clause;
END $_$;

ALTER FUNCTION "public"."table_outreach_where"("p_kind" "text", "p_mapping" "jsonb", "p_filters" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."table_refresh_interval"("p_schedule" "text") RETURNS interval
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  SELECT CASE WHEN p_schedule = 'hourly' THEN interval '1 hour' ELSE public.signal_schedule_interval(p_schedule) END
$$;

ALTER FUNCTION "public"."table_refresh_interval"("p_schedule" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."table_rerun_inputs"("p_type" "text", "p_config" "jsonb") RETURNS "text"[]
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $_$
  SELECT CASE
    WHEN p_type = 'formula' THEN coalesce((
      SELECT array_agg(DISTINCT capture[1])
      FROM regexp_matches(
        regexp_replace(coalesce(p_config->>'expression', ''),
          $pattern$"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'$pattern$, '', 'g'),
        '\{\{\s*([a-z0-9_]+)\s*\}\}', 'g'
      ) AS capture
      WHERE left(coalesce(p_config->>'expression', ''), 6) <> E'STEPS\n' OR capture[1] !~ '^__step_[1-8]$'
    ), ARRAY[]::text[])
    WHEN (p_type IN ('waterfall', 'ai', 'signal') OR
          (p_type = 'enrichment' AND
            ((p_config->>'kind' = 'http_request' AND p_config->>'method' = 'GET') OR
             p_config->>'kind' IN ('table_lookup', 'investors'))))
      AND jsonb_typeof(p_config->'rerun_keys') = 'array'
    THEN ARRAY(
      SELECT DISTINCT key FROM jsonb_array_elements_text(p_config->'rerun_keys') k(key)
      WHERE key ~ '^[a-z0-9_]+$' LIMIT 100
    )
    ELSE ARRAY[]::text[]
  END;
$_$;

ALTER FUNCTION "public"."table_rerun_inputs"("p_type" "text", "p_config" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."table_workflow_action"("p_organization_id" "uuid", "p_list_id" "uuid", "p_action" "text", "p_args" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $_$
DECLARE
  v_list public.lead_lists;
  v_column public.list_columns;
  v_preset public.table_workflow_presets;
  v_version public.table_configuration_versions;
  v_name text := nullif(btrim(p_args->>'name'), '');
  v_expression text := p_args->>'expression';
  v_url text := btrim(p_args->>'url');
  v_response_path text := btrim(p_args->>'response_path');
  v_config jsonb;
  v_refresh_queued boolean := false;
  v_columns jsonb;
  v_id uuid;
  v_changed integer;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(
    p_organization_id = public.get_user_organization_id() OR p_organization_id IN (SELECT public.get_user_org_ids()), false
  ) THEN
    RAISE EXCEPTION 'This workspace is unavailable.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_list FROM public.lead_lists
  WHERE id = p_list_id AND organization_id = p_organization_id AND source_type = 'table' AND status = 'active';
  IF NOT FOUND THEN RAISE EXCEPTION 'Table not found.'; END IF;
  IF v_name IS NOT NULL AND char_length(v_name) > 120 THEN RAISE EXCEPTION 'Use a name up to 120 characters.'; END IF;

  IF p_action IN ('save_function', 'use_function') THEN
    IF v_expression IS NULL OR left(v_expression, 6) <> E'STEPS\n' OR char_length(v_expression) > 2048
      OR cardinality(string_to_array(v_expression, E'\n')) NOT BETWEEN 3 AND 9 THEN
      RAISE EXCEPTION 'Enter between 2 and 8 Function steps within 2,048 characters.';
    END IF;
    IF p_action = 'save_function' THEN
      IF v_name IS NULL THEN RAISE EXCEPTION 'Enter a Function name.'; END IF;
      INSERT INTO public.table_workflow_presets(organization_id, kind, name, definition)
      VALUES (p_organization_id, 'function', v_name, to_jsonb(v_expression))
      RETURNING id INTO v_id;
    ELSE
      SELECT * INTO v_preset FROM public.table_workflow_presets WHERE id = (p_args->>'preset_id')::uuid
        AND organization_id = p_organization_id AND kind = 'function';
      IF NOT FOUND THEN
        RAISE EXCEPTION 'This Function is unavailable.';
      END IF;
      v_id := gen_random_uuid();
      INSERT INTO public.list_columns(id, list_id, organization_id, key, name, type, config, position)
      SELECT v_id, p_list_id, p_organization_id, 'function_' || replace(v_id::text, '-', ''), v_preset.name, 'formula',
        jsonb_build_object('expression', v_expression), coalesce(max(c.position) + 1, 0)
      FROM public.list_columns c WHERE c.list_id = p_list_id AND c.organization_id = p_organization_id;
    END IF;
    RETURN jsonb_build_object('id', v_id);
  END IF;

  IF p_action = 'save_template' THEN
    IF v_name IS NULL THEN RAISE EXCEPTION 'Enter a template name.'; END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'key', c.key, 'name', c.name, 'position', c.position, 'width', c.width, 'hidden', c.hidden,
      'type', CASE WHEN c.type IN ('text','number','url','email','phone','boolean','formula') THEN c.type ELSE 'text' END,
      'config', CASE WHEN c.type = 'formula' AND jsonb_typeof(c.config->'expression') = 'string'
        THEN jsonb_build_object('expression', c.config->>'expression') ELSE '{}'::jsonb END
    ) ORDER BY c.position, c.id), '[]'::jsonb) INTO v_columns
    FROM public.list_columns c WHERE c.list_id = p_list_id AND c.organization_id = p_organization_id;
    INSERT INTO public.table_workflow_presets(organization_id, kind, name, definition)
    VALUES (p_organization_id, 'template', v_name, v_columns) RETURNING id INTO v_id;
    RETURN jsonb_build_object('id', v_id);
  END IF;

  IF p_action = 'create_from_template' THEN
    SELECT * INTO v_preset FROM public.table_workflow_presets WHERE id = (p_args->>'preset_id')::uuid
      AND organization_id = p_organization_id AND kind = 'template';
    IF NOT FOUND THEN RAISE EXCEPTION 'Template not found.'; END IF;
    INSERT INTO public.lead_lists(organization_id, name, source_type, source_config, created_by)
      VALUES (p_organization_id, coalesce(v_name, v_preset.name), 'table', '{}'::jsonb, auth.uid()) RETURNING id INTO v_id;
    INSERT INTO public.list_columns(list_id, organization_id, key, name, type, config, position, width, hidden)
    SELECT v_id, p_organization_id, c.key, c.name,
      CASE WHEN c.type IN ('number','url','email','phone','boolean','formula') THEN c.type ELSE 'text' END,
      CASE WHEN c.type = 'formula' AND jsonb_typeof(c.config->'expression') = 'string'
        THEN jsonb_build_object('expression', c.config->>'expression') ELSE '{}'::jsonb END,
      c.position, c.width, c.hidden
    FROM jsonb_to_recordset(v_preset.definition) c(key text, name text, type text, config jsonb, position integer, width integer, hidden boolean);
    RETURN jsonb_build_object('id', v_id);
  END IF;

  IF p_action NOT IN ('save_version', 'restore_version', 'publish_sandbox', 'publish_http_sandbox') THEN RAISE EXCEPTION 'Unknown workflow action.'; END IF;
  IF p_action <> 'save_version' THEN
    -- Lock definition rows before taking the previous snapshot and block live workers.
    PERFORM 1 FROM public.list_columns c
      WHERE c.list_id = p_list_id AND c.organization_id = p_organization_id ORDER BY c.id FOR UPDATE;
    IF EXISTS (SELECT 1 FROM public.list_column_runs r WHERE r.list_id = p_list_id AND r.organization_id = p_organization_id
      AND r.status IN ('queued', 'running'))
      OR EXISTS (SELECT 1 FROM public.table_import_jobs j WHERE j.list_id = p_list_id AND j.organization_id = p_organization_id
        AND j.status IN ('queued', 'running')) THEN
      RAISE EXCEPTION 'Wait for table runs and imports to finish before changing the configuration.';
    END IF;
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'key', c.key, 'name', c.name, 'type', c.type, 'config', c.config, 'position', c.position, 'width', c.width, 'hidden', c.hidden
  ) ORDER BY c.position, c.id), '[]'::jsonb) INTO v_columns
  FROM public.list_columns c WHERE c.list_id = p_list_id AND c.organization_id = p_organization_id;

  IF p_action = 'save_version' THEN
    IF v_name IS NULL THEN RAISE EXCEPTION 'Enter a version name.'; END IF;
    INSERT INTO public.table_configuration_versions(organization_id, list_id, name, columns)
      VALUES (p_organization_id, p_list_id, v_name, v_columns) RETURNING id INTO v_id;
    RETURN jsonb_build_object('id', v_id);
  END IF;

  IF p_action IN ('publish_sandbox', 'publish_http_sandbox') THEN
    SELECT * INTO v_column FROM public.list_columns WHERE id = (p_args->>'column_id')::uuid
      AND list_id = p_list_id AND organization_id = p_organization_id;
    IF NOT FOUND OR v_column.updated_at IS DISTINCT FROM (p_args->>'expected_updated_at')::timestamptz THEN
      RAISE EXCEPTION 'The original column changed. Close the sandbox and start from the latest configuration.';
    END IF;
    IF p_action = 'publish_sandbox' THEN
      IF v_column.type <> 'formula' THEN RAISE EXCEPTION 'Choose a Formula column.'; END IF;
      IF v_expression IS NULL OR char_length(btrim(v_expression)) NOT BETWEEN 1 AND 2048 THEN RAISE EXCEPTION 'Enter an expression.'; END IF;
      v_config := jsonb_set(v_column.config, '{expression}', to_jsonb(v_expression));
    ELSE
      IF v_column.type <> 'enrichment' OR v_column.config->>'kind' IS DISTINCT FROM 'http_request'
        OR v_column.config->>'method' IS DISTINCT FROM 'GET' THEN
        RAISE EXCEPTION 'Choose an HTTP GET column.';
      END IF;
      IF v_url IS NULL OR char_length(v_url) > 4096 OR v_url !~* '^https://[a-z0-9.-]+(:443)?([/?]|$)'
        OR strpos(v_url, chr(92)) > 0 OR strpos(v_url, '#') > 0
        OR regexp_replace(lower(substring(v_url FROM '(?i)^https://([^/?#]+)')), ':443$', '') IS DISTINCT FROM
           regexp_replace(lower(substring(v_column.config->>'url' FROM '(?i)^https://([^/?#]+)')), ':443$', '') THEN
        RAISE EXCEPTION 'Keep the original HTTPS endpoint host and port.';
      END IF;
      IF v_response_path IS NULL OR char_length(v_response_path) > 256 OR
        (v_response_path <> '' AND v_response_path !~ '^[^[:space:].]+(\.[^[:space:].]+)*$') THEN
        RAISE EXCEPTION 'Enter a valid response field path.';
      END IF;
      v_config := v_column.config || jsonb_build_object('url', v_url, 'response_path', v_response_path);
    END IF;
    IF v_config = v_column.config THEN RAISE EXCEPTION 'Make a change before publishing.'; END IF;
    v_name := 'Before sandbox publish';
  ELSE
    SELECT * INTO v_version FROM public.table_configuration_versions WHERE id = (p_args->>'version_id')::uuid
      AND list_id = p_list_id AND organization_id = p_organization_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Configuration version not found.'; END IF;
    v_name := 'Before configuration restore';
  END IF;

  INSERT INTO public.table_configuration_versions(organization_id, list_id, name, columns)
    VALUES (p_organization_id, p_list_id, v_name, v_columns) RETURNING id INTO v_id;
  IF p_action IN ('publish_sandbox', 'publish_http_sandbox') THEN
    UPDATE public.list_columns SET config = v_config, updated_at = clock_timestamp()
    WHERE id = v_column.id AND list_id = p_list_id AND organization_id = p_organization_id;
  ELSE
    -- Reapply settings to matching stable IDs. Do not delete columns or restore data.
    -- Omit HTTP mappings when their generated field no longer exists, so restoring
    -- an older request does not recreate a removed field.
    WITH restorable AS (
      SELECT prior.id, prior.key, prior.name, prior.type, prior.position, prior.width, prior.hidden,
        CASE WHEN prior.type = 'enrichment' AND prior.config->>'kind' = 'http_request'
          AND jsonb_typeof(prior.config->'response_outputs') = 'array'
        THEN jsonb_set(prior.config, '{response_outputs}', coalesce((
          SELECT jsonb_agg(output.definition ORDER BY output.ord)
          FROM jsonb_array_elements(prior.config->'response_outputs') WITH ORDINALITY output(definition, ord)
          WHERE EXISTS (
            SELECT 1 FROM public.list_columns field WHERE field.list_id = p_list_id AND field.organization_id = p_organization_id
              AND field.key = output.definition->>'key' AND field.config->>'from_column_id' = prior.id::text
              AND field.config->'http_output' = 'true'::jsonb AND field.type = 'text'
          )
        ), '[]'::jsonb))
        ELSE prior.config END AS config
      FROM jsonb_to_recordset(v_version.columns) prior(
        id uuid, key text, name text, type text, config jsonb, position integer, width integer, hidden boolean
      )
    )
    UPDATE public.list_columns c SET name = prior.name, config = prior.config, position = prior.position,
      width = prior.width, hidden = prior.hidden, updated_at = clock_timestamp()
    FROM restorable prior
    WHERE c.id = prior.id AND c.key = prior.key AND c.type = prior.type AND c.list_id = p_list_id
      AND c.organization_id = p_organization_id
      AND (c.name, c.config, c.position, c.width, c.hidden) IS DISTINCT FROM (prior.name, prior.config, prior.position, prior.width, prior.hidden);
  END IF;
  GET DIAGNOSTICS v_changed = ROW_COUNT;
  IF p_action = 'publish_sandbox' THEN
    v_refresh_queued := table_workflow_internal.queue_formula_refresh(p_organization_id, p_list_id, v_column.id);
  END IF;
  RETURN jsonb_build_object('id', v_id, 'columns_updated', v_changed, 'refresh_queued', v_refresh_queued);
END;
$_$;

ALTER FUNCTION "public"."table_workflow_action"("p_organization_id" "uuid", "p_list_id" "uuid", "p_action" "text", "p_args" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."trg_email_enrollment_job_promote_next"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_next UUID;
BEGIN
  v_next := public.promote_queued_email_enrollment_job(NEW.sequence_id);
  IF v_next IS NOT NULL THEN
    PERFORM public.kick_email_enrollment_job(v_next);
  END IF;
  RETURN NULL;
END;
$$;

ALTER FUNCTION "public"."trg_email_enrollment_job_promote_next"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."trg_postshiba_rebalance_cluster_row"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_team text;
begin
  if tg_op = 'DELETE' then
    select team_id into v_team from postshiba_connections where id = old.connection_id;
    if v_team is not null then
      perform postshiba_rebalance_cluster(v_team, old.cluster_id);
    end if;
    return null;
  end if;
  select team_id into v_team from postshiba_connections where id = new.connection_id;
  if v_team is not null then
    perform postshiba_rebalance_cluster(v_team, new.cluster_id);
  end if;
  return null;
end;
$$;

ALTER FUNCTION "public"."trg_postshiba_rebalance_cluster_row"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_library_signal_table"("p_table" "uuid", "p_patch" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_org uuid;
  v_clean jsonb;
BEGIN
  SELECT organization_id INTO v_org FROM lead_lists
  WHERE id = p_table AND source_type = 'table' AND source_config->>'kind' = 'signal_library';
  IF v_org IS NULL OR get_user_org_role(auth.uid(), v_org) IS NULL THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  SELECT coalesce(jsonb_object_agg(key, value), '{}'::jsonb) INTO v_clean
  FROM jsonb_each(coalesce(p_patch, '{}'::jsonb))
  WHERE key IN ('types', 'countries', 'employee_bands', 'keywords', 'paused');
  UPDATE lead_lists SET source_config = source_config || v_clean WHERE id = p_table;
END;
$$;

ALTER FUNCTION "public"."update_library_signal_table"("p_table" "uuid", "p_patch" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_signal_agent_table"("p_table" "uuid", "p_patch" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_org   uuid;
  v_clean jsonb;
BEGIN
  SELECT organization_id INTO v_org FROM lead_lists
  WHERE id = p_table AND source_type = 'table' AND source_config->>'kind' = 'signal_agent';
  IF v_org IS NULL OR get_user_org_role(auth.uid(), v_org) IS NULL THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_patch ? 'schedule' AND p_patch->>'schedule' NOT IN ('daily', 'weekly', 'biweekly', 'monthly') THEN
    RAISE EXCEPTION 'Schedule must be daily, weekly, biweekly or monthly';
  END IF;
  IF p_patch ? 'prompt' AND nullif(btrim(p_patch->>'prompt'), '') IS NULL THEN
    RAISE EXCEPTION 'Describe what the agent should look for';
  END IF;

  SELECT coalesce(jsonb_object_agg(key, CASE WHEN key = 'max_rows'
           THEN to_jsonb(LEAST(GREATEST(coalesce((value #>> '{}')::int, 25), 1), 100)) ELSE value END), '{}'::jsonb)
    INTO v_clean
  FROM jsonb_each(coalesce(p_patch, '{}'::jsonb))
  WHERE key IN ('prompt', 'schedule', 'max_rows', 'paused');

  IF (p_patch->>'paused') = 'false' THEN
    v_clean := v_clean || jsonb_build_object('next_run_at', now());
  END IF;
  UPDATE lead_lists SET source_config = source_config || v_clean WHERE id = p_table;
END;
$$;

ALTER FUNCTION "public"."update_signal_agent_table"("p_table" "uuid", "p_patch" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."upsert_signal_people"("p_subscription_id" "uuid", "p_rows" "jsonb") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_org   uuid;
  v_table uuid;
  n       integer;
BEGIN
  SELECT organization_id INTO v_org FROM pack_subscriptions WHERE id = p_subscription_id;
  IF v_org IS NULL THEN RETURN 0; END IF;
  v_table := signal_table_for(v_org, p_subscription_id);
  IF v_table IS NULL THEN RETURN 0; END IF;
  PERFORM ensure_signal_people_columns(v_table, v_org);

  INSERT INTO list_rows (list_id, organization_id, data, dedupe_key, cell_meta)
  SELECT v_table, v_org,
         jsonb_strip_nulls(r.data) || jsonb_build_object('engagements', greatest(jsonb_array_length(coalesce(r.keys, '[]'::jsonb)), 1)),
         'person:' || lower(r.linkedin_url),
         jsonb_build_object('_signal', jsonb_build_object('keys', coalesce(r.keys, '[]'::jsonb)))
  FROM jsonb_to_recordset(p_rows) AS r(linkedin_url text, data jsonb, keys jsonb)
  WHERE coalesce(r.linkedin_url, '') <> ''
  ON CONFLICT (list_id, dedupe_key) DO UPDATE SET
    cell_meta = list_rows.cell_meta || jsonb_build_object('_signal', jsonb_build_object('keys',
      (SELECT coalesce(jsonb_agg(DISTINCT k), '[]'::jsonb)
       FROM jsonb_array_elements(coalesce(list_rows.cell_meta->'_signal'->'keys', '[]'::jsonb) || (EXCLUDED.cell_meta->'_signal'->'keys')) k))),
    data = list_rows.data || (EXCLUDED.data - 'engagements') || jsonb_build_object('engagements',
      (SELECT greatest(count(DISTINCT k), 1)
       FROM jsonb_array_elements(coalesce(list_rows.cell_meta->'_signal'->'keys', '[]'::jsonb) || (EXCLUDED.cell_meta->'_signal'->'keys')) k)),
    updated_at = now();
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;

ALTER FUNCTION "public"."upsert_signal_people"("p_subscription_id" "uuid", "p_rows" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."workflows_guard"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NEW.status = 'live' AND NEW.live_version IS NULL THEN
    RAISE EXCEPTION 'Publish the workflow before turning it on';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

ALTER FUNCTION "public"."workflows_guard"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."zz_cleanup_load_test"() RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE n int;
BEGIN
  IF to_regclass('public.zz_import_load_test') IS NULL THEN
    PERFORM cron.unschedule('zz-load-test-cleanup');
    RETURN 'already done';
  END IF;
  DELETE FROM crm_contacts WHERE id IN (
    SELECT c.id FROM crm_contacts c
    JOIN zz_import_load_test t ON t.org_id = c.organization_id
    JOIN organizations o ON o.id = t.org_id AND o.name LIKE 'ZZ import load test%'
    LIMIT 1500);
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n > 0 THEN RETURN n || ' contacts deleted'; END IF;
  DELETE FROM organizations
  WHERE id IN (SELECT org_id FROM zz_import_load_test) AND name LIKE 'ZZ import load test%';
  DROP TABLE public.zz_import_load_test;
  PERFORM cron.unschedule('zz-load-test-cleanup');
  RETURN 'finished';
END $$;

ALTER FUNCTION "public"."zz_cleanup_load_test"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "table_workflow_internal"."queue_formula_refresh"("p_organization_id" "uuid", "p_list_id" "uuid", "p_column_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_run uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(
    p_organization_id = public.get_user_organization_id() OR p_organization_id IN (SELECT public.get_user_org_ids()), false
  ) THEN
    RAISE EXCEPTION 'This workspace is unavailable.' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.list_column_runs (organization_id, list_id, column_id, scope, max_row_id, total_estimate, engine, created_by)
  SELECT c.organization_id, c.list_id, c.id, 'all', latest.id, coalesce(l.lead_count, 0), 'api', auth.uid()
  FROM public.list_columns c
  JOIN public.lead_lists l ON l.id = c.list_id AND l.organization_id = c.organization_id
  JOIN public.organizations o ON o.id = c.organization_id
  CROSS JOIN LATERAL (
    SELECT r.id FROM public.list_rows r WHERE r.list_id = c.list_id AND r.organization_id = c.organization_id
    ORDER BY r.id DESC LIMIT 1
  ) latest
  WHERE c.id = p_column_id AND c.list_id = p_list_id AND c.organization_id = p_organization_id AND c.type = 'formula'
    AND l.source_type = 'table' AND l.status = 'active'
    AND o.status IS DISTINCT FROM 'archived' AND NOT coalesce(o.is_suspended, false)
    AND NOT EXISTS (
      SELECT 1 FROM public.list_column_runs r WHERE r.column_id = c.id AND r.status IN ('queued', 'running')
    )
  RETURNING id INTO v_run;
  RETURN v_run IS NOT NULL;
END;
$$;

ALTER FUNCTION "table_workflow_internal"."queue_formula_refresh"("p_organization_id" "uuid", "p_list_id" "uuid", "p_column_id" "uuid") OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "aca_magnet_internal"."actions" (
    "lead_id" "uuid" NOT NULL,
    "action_key" "text" NOT NULL,
    "intent" "text",
    "source_message_id" "uuid",
    "queue_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "aca_magnet_internal"."actions" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "aca_magnet_internal"."conversation_jobs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "lead_id" "uuid" NOT NULL,
    "action_key" "text" NOT NULL,
    "state" "text" DEFAULT 'queued'::"text" NOT NULL,
    "claimed_at" timestamp with time zone,
    "attempts" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "conversation_jobs_state_check" CHECK (("state" = ANY (ARRAY['queued'::"text", 'working'::"text", 'sent_to_queue'::"text", 'ignored'::"text", 'handoff'::"text", 'stale'::"text"])))
);

ALTER TABLE "aca_magnet_internal"."conversation_jobs" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "aca_magnet_internal"."pilots" (
    "campaign_id" "uuid" NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "asset" "text" NOT NULL,
    "enabled_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "pilots_asset_check" CHECK (("asset" = ANY (ARRAY['claude'::"text", 'astra'::"text"])))
);

ALTER TABLE "aca_magnet_internal"."pilots" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "aca_magnet_internal"."qualifications" (
    "lead_id" "uuid" NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "campaign_id" "uuid" NOT NULL,
    "sender_id" "uuid" NOT NULL,
    "recipient_id" "text" NOT NULL,
    "policy" "text" DEFAULT 'aca-gtm-v1'::"text" NOT NULL,
    "state" "text" NOT NULL,
    "attempts" integer DEFAULT 0 NOT NULL,
    "claimed_at" timestamp with time zone NOT NULL,
    "claim_id" "uuid" NOT NULL,
    "next_attempt_at" timestamp with time zone,
    "observed_at" timestamp with time zone,
    "source" "text",
    "evidence" "text",
    CONSTRAINT "qualifications_state_check" CHECK (("state" = ANY (ARRAY['checking'::"text", 'retry'::"text", 'fit'::"text", 'not_fit'::"text", 'unknown'::"text"])))
);

ALTER TABLE "aca_magnet_internal"."qualifications" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "aca_magnet_internal"."threads" (
    "lead_id" "uuid" NOT NULL,
    "campaign_id" "uuid" NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "sender_id" "uuid" NOT NULL,
    "recipient_id" "text" NOT NULL,
    "chat_id" "text" NOT NULL,
    "initial_queue_id" "uuid" NOT NULL,
    "delivered_at" timestamp with time zone NOT NULL,
    "conversation_id" "uuid"
);

ALTER TABLE "aca_magnet_internal"."threads" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."aca_activation_events" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "event_type" "text" NOT NULL,
    "detail_code" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "aca_activation_events_detail_code_check" CHECK ((("detail_code" IS NULL) OR ("char_length"("detail_code") <= 64))),
    CONSTRAINT "aca_activation_events_event_type_check" CHECK (("event_type" = ANY (ARRAY['sandbox_started'::"text", 'sandbox_error'::"text", 'checkout_attempted'::"text", 'checkout_created'::"text", 'checkout_error'::"text", 'checkout_confirmed'::"text", 'checkout_confirm_error'::"text"])))
);

ALTER TABLE "public"."aca_activation_events" OWNER TO "postgres";

COMMENT ON TABLE "public"."aca_activation_events" IS 'Service-only operational onboarding and billing telemetry. No customer PII, card data, tokens, checkout URLs or raw provider errors.';

CREATE TABLE IF NOT EXISTS "public"."ad_accounts" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "connection_id" "uuid" NOT NULL,
    "platform" "text" DEFAULT 'meta'::"text" NOT NULL,
    "external_id" "text" NOT NULL,
    "name" "text",
    "currency" "text",
    "timezone_name" "text",
    "account_status" integer,
    "enabled" boolean DEFAULT false NOT NULL,
    "last_synced_at" timestamp with time zone,
    "sync_error" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."ad_accounts" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."ad_connections" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "platform" "text" DEFAULT 'meta'::"text" NOT NULL,
    "auth_method" "text" NOT NULL,
    "app_id" "text",
    "app_secret_encrypted" "text",
    "access_token_encrypted" "text",
    "token_expires_at" timestamp with time zone,
    "external_user_id" "text",
    "external_user_name" "text",
    "scopes" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "last_error" "text",
    "last_synced_at" timestamp with time zone,
    "connected_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "ad_connections_auth_check" CHECK (("auth_method" = ANY (ARRAY['token'::"text", 'oauth'::"text"]))),
    CONSTRAINT "ad_connections_platform_check" CHECK (("platform" = 'meta'::"text")),
    CONSTRAINT "ad_connections_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'active'::"text", 'expired'::"text", 'error'::"text"])))
);

ALTER TABLE "public"."ad_connections" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."ad_metrics_daily" (
    "ad_id" "uuid" NOT NULL,
    "date" "date" NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "impressions" bigint DEFAULT 0 NOT NULL,
    "reach" bigint DEFAULT 0 NOT NULL,
    "spend" numeric(14,2) DEFAULT 0 NOT NULL,
    "link_clicks" bigint DEFAULT 0 NOT NULL,
    "video_3s_views" bigint DEFAULT 0 NOT NULL,
    "thruplays" bigint DEFAULT 0 NOT NULL,
    "actions" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "action_values" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "currency" "text",
    "synced_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."ad_metrics_daily" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."ads" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "ad_account_id" "uuid" NOT NULL,
    "platform" "text" DEFAULT 'meta'::"text" NOT NULL,
    "external_ad_id" "text" NOT NULL,
    "name" "text",
    "effective_status" "text",
    "campaign_id" "text",
    "campaign_name" "text",
    "adset_id" "text",
    "adset_name" "text",
    "thumbnail_url" "text",
    "first_seen_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "last_seen_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."ads" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."agent_runners" (
    "organization_id" "uuid" NOT NULL,
    "label" "text" NOT NULL,
    "user_id" "uuid",
    "agent" "text",
    "kinds" "text"[],
    "last_seen_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "last_claim_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "kinds_key" "text" DEFAULT ''::"text" NOT NULL,
    CONSTRAINT "agent_runners_label_len" CHECK (("char_length"("label") <= 120))
);

ALTER TABLE "public"."agent_runners" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."ai_agents" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "use_case" "text" DEFAULT 'web'::"text" NOT NULL,
    "instructions" "text" DEFAULT ''::"text" NOT NULL,
    "inputs" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "outputs" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "categories" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "model" "text" DEFAULT 'anthropic/claude-sonnet-4.5'::"text" NOT NULL,
    "max_results" integer DEFAULT 5 NOT NULL,
    "version" integer DEFAULT 1 NOT NULL,
    "archived_at" timestamp with time zone,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "ai_agents_use_case_check" CHECK (("use_case" = ANY (ARRAY['content'::"text", 'classify'::"text", 'web'::"text"])))
);

ALTER TABLE "public"."ai_agents" OWNER TO "postgres";

ALTER TABLE "public"."api_keys" DROP CONSTRAINT IF EXISTS "api_keys_provider_check";

ALTER TABLE "public"."api_keys" ADD CONSTRAINT api_keys_provider_check CHECK (provider = ANY(ARRAY[CAST('openrouter' AS text), CAST('ollama' AS text), CAST('openai' AS text), CAST('replicate' AS text), CAST('elevenlabs' AS text), CAST('fal' AS text), CAST('apify' AS text), CAST('youtube' AS text), CAST('leadconnector' AS text), CAST('gohighlevel' AS text), CAST('unipile' AS text), CAST('unipile_v2' AS text), CAST('apollo' AS text), CAST('hunter' AS text), CAST('prospeo' AS text), CAST('zapmail' AS text), CAST('heygen' AS text), CAST('pixabay' AS text), CAST('pexels' AS text), CAST('porkbun' AS text), CAST('mailtester_ninja' AS text), CAST('moltsets' AS text), CAST('quickenrich' AS text), CAST('alibaba' AS text), CAST('opencode' AS text), CAST('twilio' AS text), CAST('zernio' AS text), CAST('blitzapi' AS text), CAST('getleads' AS text), CAST('oxylabs' AS text)]));

ALTER TABLE "public"."autopilot_idea_pools" ADD COLUMN IF NOT EXISTS slot_group_id uuid;

ALTER TABLE "public"."autopilots" ADD COLUMN IF NOT EXISTS engine text DEFAULT CAST('pipeline' AS text) NOT NULL;

ALTER TABLE "public"."autopilots" ADD COLUMN IF NOT EXISTS slot_review boolean DEFAULT FALSE NOT NULL;

ALTER TABLE "public"."autopilots" ADD CONSTRAINT autopilots_engine_check CHECK (engine = ANY(ARRAY[CAST('pipeline' AS text), CAST('slots' AS text)]));

ALTER TABLE "public"."email_sending_domains" ADD COLUMN IF NOT EXISTS postshiba_cluster_id text;

ALTER TABLE "public"."email_sending_domains" ADD COLUMN IF NOT EXISTS warmup_day integer DEFAULT 0 NOT NULL;

ALTER TABLE "public"."email_sending_domains" ADD COLUMN IF NOT EXISTS last_probe_recovery_day date;

ALTER TABLE "public"."email_sending_domains" ADD COLUMN IF NOT EXISTS last_probe_skip_at timestamp with time zone;

ALTER TABLE "public"."email_sending_domains" ADD COLUMN IF NOT EXISTS last_probe_skip_reason text;

COMMENT ON COLUMN "public"."email_sending_domains"."warmup_day" IS 'Distinct UTC days on which any mailbox on this domain had a confirmed-delivered warmup send. Ramps the per-domain warmup mesh cap. Maintained by recompute_warmup_day.';

ALTER TABLE "public"."blueprints" ADD COLUMN IF NOT EXISTS format_kind text;

ALTER TABLE "public"."blueprints" ADD CONSTRAINT blueprints_format_kind_check CHECK (format_kind IS NULL OR format_kind = ANY(ARRAY[CAST('text' AS text), CAST('image' AS text), CAST('carousel' AS text), CAST('video' AS text), CAST('article' AS text)]));

CREATE TABLE IF NOT EXISTS "public"."calendar_youtube_media_limits" (
    "organization_id" "uuid" NOT NULL,
    "max_workspace_bytes" bigint NOT NULL,
    CONSTRAINT "calendar_youtube_media_limits_max_workspace_bytes_check" CHECK (("max_workspace_bytes" > 0))
);

ALTER TABLE "public"."calendar_youtube_media_limits" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."campaign_trigger_apify_sources" (
    "organization_id" "uuid" NOT NULL,
    "source_key" "text" NOT NULL,
    "kind" "text" NOT NULL,
    "target" "text" NOT NULL,
    "run_id" "text",
    "dataset_id" "text",
    "run_started_at" timestamp with time zone,
    "ingest_offset" integer DEFAULT 0 NOT NULL,
    "started_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "checked_at" timestamp with time zone,
    "last_success_at" timestamp with time zone,
    "last_error" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "campaign_trigger_apify_sources_kind_check" CHECK (("kind" = ANY (ARRAY['post'::"text", 'profile'::"text"])))
);

ALTER TABLE "public"."campaign_trigger_apify_sources" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."company_investor_lookups" (
    "company_domain" "text" NOT NULL,
    "company_name" "text",
    "found" integer DEFAULT 0 NOT NULL,
    "sources" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "looked_up_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."company_investor_lookups" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."company_investors" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_domain" "text" NOT NULL,
    "company_name" "text",
    "firm_id" "uuid" NOT NULL,
    "round" "text",
    "amount" "text",
    "announced_on" "text",
    "is_lead" boolean DEFAULT false NOT NULL,
    "source" "text" DEFAULT 'news'::"text" NOT NULL,
    "source_url" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "company_investors_source_check" CHECK (("source" = ANY (ARRAY['news'::"text", 'form_d'::"text", 'portfolio_page'::"text", 'manual'::"text"])))
);

ALTER TABLE "public"."company_investors" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."competitor_ads" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "competitor_id" "uuid",
    "scrape_id" "uuid",
    "ad_archive_id" "text" NOT NULL,
    "page_name" "text",
    "page_id" "text",
    "body" "text",
    "title" "text",
    "cta" "text",
    "link_url" "text",
    "display_format" "text",
    "media_url" "text",
    "thumbnail_url" "text",
    "platforms" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "variants" integer,
    "started_at" timestamp with time zone,
    "ended_at" timestamp with time zone,
    "is_active" boolean,
    "first_seen_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "last_seen_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "meta_archive_seen_at" timestamp with time zone,
    "discover_search_text" "text" GENERATED ALWAYS AS (((((COALESCE("page_name", ''::"text") || ' '::"text") || COALESCE("title", ''::"text")) || ' '::"text") || COALESCE("body", ''::"text"))) STORED
);

ALTER TABLE "public"."competitor_ads" OWNER TO "postgres";

ALTER TABLE "public"."contact_email_sequences" DROP CONSTRAINT IF EXISTS "contact_email_sequences_pushed_to_tool_check";

ALTER TABLE "public"."contact_email_sequences" ADD CONSTRAINT contact_email_sequences_pushed_to_tool_check CHECK (CAST(pushed_to_tool AS text) = ANY(ARRAY[CAST('smartlead' AS text), CAST('instantly' AS text), CAST('leadconnector' AS text), CAST('plusvibe' AS text)]));

CREATE TABLE IF NOT EXISTS "public"."contact_fit_checks" (
    "contact_id" "uuid" NOT NULL,
    "criteria_key" "text" NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "verdict" "text" NOT NULL,
    "score" integer,
    "reason" "text",
    "missing" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "model" "text",
    "checked_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "contact_fit_checks_score_check" CHECK ((("score" >= 0) AND ("score" <= 100))),
    CONSTRAINT "contact_fit_checks_verdict_check" CHECK (("verdict" = ANY (ARRAY['match'::"text", 'no_match'::"text", 'unknown'::"text"])))
);

ALTER TABLE "public"."contact_fit_checks" OWNER TO "postgres";

COMMENT ON TABLE "public"."contact_fit_checks" IS 'AI verdict of a contact against plain-language fit criteria (enroll_filter_criteria.ai_fit.text), keyed by ai_fit_key(text). Written by the lead-fit-check edge function; read by filter_contact_ids_by_criteria.';

CREATE TABLE IF NOT EXISTS "public"."creative_angles" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "code" "text" NOT NULL,
    "name" "text" NOT NULL,
    "thesis" "text" NOT NULL,
    "kind" "text" NOT NULL,
    "awareness" "text" DEFAULT 'problem'::"text" NOT NULL,
    "icp_id" "uuid",
    "product_id" "uuid",
    "channels" "text"[] DEFAULT ARRAY['organic'::"text"] NOT NULL,
    "evidence" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "status" "text" DEFAULT 'hypothesis'::"text" NOT NULL,
    "notes" "text",
    "created_by_label" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "creative_angles_awareness_check" CHECK (("awareness" = ANY (ARRAY['unaware'::"text", 'problem'::"text", 'solution'::"text", 'product'::"text", 'most_aware'::"text"]))),
    CONSTRAINT "creative_angles_channels_check" CHECK ((("channels" <@ ARRAY['organic'::"text", 'paid'::"text"]) AND ("cardinality"("channels") > 0))),
    CONSTRAINT "creative_angles_evidence_array" CHECK (("jsonb_typeof"("evidence") = 'array'::"text")),
    CONSTRAINT "creative_angles_kind_check" CHECK (("kind" = ANY (ARRAY['pain'::"text", 'desire'::"text", 'objection_flip'::"text", 'us_vs_them'::"text", 'proof'::"text", 'story'::"text", 'contrarian'::"text", 'newsjack'::"text", 'mechanism'::"text"]))),
    CONSTRAINT "creative_angles_name_len" CHECK ((("char_length"("name") >= 1) AND ("char_length"("name") <= 120))),
    CONSTRAINT "creative_angles_status_check" CHECK (("status" = ANY (ARRAY['hypothesis'::"text", 'testing'::"text", 'winner'::"text", 'loser'::"text", 'retired'::"text"]))),
    CONSTRAINT "creative_angles_thesis_len" CHECK ((("char_length"("thesis") >= 1) AND ("char_length"("thesis") <= 600)))
);

ALTER TABLE "public"."creative_angles" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."creative_assets" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "brief_id" "uuid" NOT NULL,
    "channel" "text" NOT NULL,
    "platform" "text",
    "publish_queue_id" "uuid",
    "external_ad_id" "text",
    "external_ad_name" "text",
    "created_by_label" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "creative_assets_channel_check" CHECK (("channel" = ANY (ARRAY['organic'::"text", 'paid'::"text"]))),
    CONSTRAINT "creative_assets_target_check" CHECK ((("publish_queue_id" IS NOT NULL) OR ("external_ad_id" IS NOT NULL)))
);

ALTER TABLE "public"."creative_assets" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."creative_briefs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "code" "text" NOT NULL,
    "angle_id" "uuid" NOT NULL,
    "hook_id" "uuid",
    "test_id" "uuid",
    "channel" "text" NOT NULL,
    "platform" "text" NOT NULL,
    "format" "text" NOT NULL,
    "objective" "text" DEFAULT 'engagement'::"text" NOT NULL,
    "audience_note" "text",
    "beats" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "proof" "text",
    "cta" "text",
    "destination_url" "text",
    "notes" "text",
    "status" "text" DEFAULT 'draft'::"text" NOT NULL,
    "content_idea_id" "uuid",
    "created_by_label" "text",
    "approved_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "concept_id" "uuid",
    CONSTRAINT "creative_briefs_beats_array" CHECK (("jsonb_typeof"("beats") = 'array'::"text")),
    CONSTRAINT "creative_briefs_channel_check" CHECK (("channel" = ANY (ARRAY['organic'::"text", 'paid'::"text"]))),
    CONSTRAINT "creative_briefs_format_check" CHECK (("format" = ANY (ARRAY['text_post'::"text", 'image'::"text", 'carousel'::"text", 'ugc'::"text", 'talking_head'::"text", 'demo'::"text", 'founder_story'::"text", 'listicle'::"text", 'meme'::"text", 'static'::"text", 'vsl'::"text", 'short_video'::"text", 'thread'::"text", 'document'::"text"]))),
    CONSTRAINT "creative_briefs_objective_check" CHECK (("objective" = ANY (ARRAY['reach'::"text", 'engagement'::"text", 'followers'::"text", 'leads'::"text", 'sales'::"text", 'retargeting'::"text"]))),
    CONSTRAINT "creative_briefs_platform_check" CHECK (("platform" = ANY (ARRAY['linkedin'::"text", 'instagram'::"text", 'tiktok'::"text", 'x'::"text", 'facebook'::"text", 'youtube'::"text", 'threads'::"text", 'meta_ads'::"text", 'tiktok_ads'::"text", 'google_ads'::"text", 'linkedin_ads'::"text", 'youtube_ads'::"text"]))),
    CONSTRAINT "creative_briefs_status_check" CHECK (("status" = ANY (ARRAY['draft'::"text", 'approved'::"text", 'in_production'::"text", 'live'::"text", 'done'::"text", 'killed'::"text"])))
);

ALTER TABLE "public"."creative_briefs" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."creative_concepts" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "angle_id" "uuid",
    "code" "text" NOT NULL,
    "title" "text" NOT NULL,
    "format" "text",
    "channels" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "premise" "text" NOT NULL,
    "visual" "text",
    "why" "text",
    "status" "text" DEFAULT 'idea'::"text" NOT NULL,
    "created_by_label" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "format_id" "uuid",
    "platform" "text",
    "hook" "text",
    "body" "text",
    "cta" "text",
    "visual_prompt" "text",
    "visual_url" "text",
    "visual_status" "text" DEFAULT 'none'::"text" NOT NULL,
    "visual_error" "text",
    "inspired_by" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "change" "text",
    "content_idea_id" "uuid",
    "post_group_id" "uuid",
    "launched_at" timestamp with time zone,
    "strategy" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "learning" "jsonb",
    "handoff_started_at" timestamp with time zone,
    CONSTRAINT "creative_concepts_learning_check" CHECK (("jsonb_typeof"("learning") = 'object'::"text")),
    CONSTRAINT "creative_concepts_status_check" CHECK (("status" = ANY (ARRAY['idea'::"text", 'approved'::"text", 'launched'::"text", 'briefed'::"text", 'retired'::"text"]))),
    CONSTRAINT "creative_concepts_strategy_check" CHECK (("jsonb_typeof"("strategy") = 'object'::"text")),
    CONSTRAINT "creative_concepts_visual_status_check" CHECK (("visual_status" = ANY (ARRAY['none'::"text", 'generating'::"text", 'ready'::"text", 'failed'::"text"])))
);

ALTER TABLE "public"."creative_concepts" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."creative_counters" (
    "organization_id" "uuid" NOT NULL,
    "scope" "text" NOT NULL,
    "n" integer DEFAULT 0 NOT NULL
);

ALTER TABLE "public"."creative_counters" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."creative_formats" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "code" "text" NOT NULL,
    "name" "text" NOT NULL,
    "kind" "text" DEFAULT 'template'::"text" NOT NULL,
    "mechanic" "text" NOT NULL,
    "rules" "text",
    "example" "text",
    "medium" "text",
    "channels" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "character_ids" "uuid"[] DEFAULT '{}'::"uuid"[] NOT NULL,
    "blueprint_id" "uuid",
    "evidence" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "status" "text" DEFAULT 'spotted'::"text" NOT NULL,
    "notes" "text",
    "created_by_label" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "creative_formats_kind_check" CHECK (("kind" = ANY (ARRAY['character'::"text", 'series'::"text", 'template'::"text", 'trend'::"text"]))),
    CONSTRAINT "creative_formats_status_check" CHECK (("status" = ANY (ARRAY['spotted'::"text", 'trial'::"text", 'proven'::"text", 'worn_out'::"text", 'retired'::"text"])))
);

ALTER TABLE "public"."creative_formats" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."creative_hooks" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "angle_id" "uuid" NOT NULL,
    "code" "text" NOT NULL,
    "text" "text" NOT NULL,
    "hook_type" "text" NOT NULL,
    "modality" "text" DEFAULT 'caption'::"text" NOT NULL,
    "status" "text" DEFAULT 'hypothesis'::"text" NOT NULL,
    "created_by_label" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "creative_hooks_modality_check" CHECK (("modality" = ANY (ARRAY['spoken'::"text", 'on_screen'::"text", 'caption'::"text", 'headline'::"text", 'visual'::"text"]))),
    CONSTRAINT "creative_hooks_status_check" CHECK (("status" = ANY (ARRAY['hypothesis'::"text", 'testing'::"text", 'winner'::"text", 'loser'::"text", 'retired'::"text"]))),
    CONSTRAINT "creative_hooks_text_len" CHECK ((("char_length"("text") >= 1) AND ("char_length"("text") <= 400))),
    CONSTRAINT "creative_hooks_type_check" CHECK (("hook_type" = ANY (ARRAY['question'::"text", 'stat'::"text", 'callout'::"text", 'contrarian'::"text", 'story'::"text", 'pattern_interrupt'::"text", 'demo'::"text", 'before_after'::"text", 'promise'::"text", 'curiosity'::"text"])))
);

ALTER TABLE "public"."creative_hooks" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."creative_scrapes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "kind" "text" NOT NULL,
    "source" "text" NOT NULL,
    "target" "text" NOT NULL,
    "target_label" "text",
    "whose" "text" DEFAULT 'competitor'::"text" NOT NULL,
    "competitor_id" "uuid",
    "actor" "text" NOT NULL,
    "input" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "max_items" integer NOT NULL,
    "quote_usd" numeric(10,4) NOT NULL,
    "status" "text" DEFAULT 'quoted'::"text" NOT NULL,
    "apify_run_id" "text",
    "dataset_id" "text",
    "items_ingested" integer DEFAULT 0 NOT NULL,
    "cost_usd" numeric(10,4),
    "error" "text",
    "created_by_label" "text",
    "confirmed_by_label" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "confirmed_at" timestamp with time zone,
    "finished_at" timestamp with time zone,
    CONSTRAINT "creative_scrapes_kind_check" CHECK (("kind" = ANY (ARRAY['competitor_ads'::"text", 'reviews'::"text"]))),
    CONSTRAINT "creative_scrapes_source_check" CHECK (("source" = ANY (ARRAY['meta_ad_library'::"text", 'trustpilot'::"text", 'g2'::"text", 'google_maps'::"text"]))),
    CONSTRAINT "creative_scrapes_status_check" CHECK (("status" = ANY (ARRAY['quoted'::"text", 'running'::"text", 'succeeded'::"text", 'failed'::"text", 'cancelled'::"text", 'expired'::"text"]))),
    CONSTRAINT "creative_scrapes_whose_check" CHECK (("whose" = ANY (ARRAY['own'::"text", 'competitor'::"text"])))
);

ALTER TABLE "public"."creative_scrapes" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."creative_settings" (
    "organization_id" "uuid" NOT NULL,
    "enabled" boolean DEFAULT true NOT NULL,
    "voc_mined_until" timestamp with time zone,
    "voc_batch_min" integer DEFAULT 20 NOT NULL,
    "review_every_days" integer DEFAULT 7 NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "paid_conversion_event" "text" DEFAULT 'auto'::"text" NOT NULL,
    "paid_min_impressions" integer DEFAULT 3000 NOT NULL,
    "research_sources" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL
);

ALTER TABLE "public"."creative_settings" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."creative_tests" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "code" "text" NOT NULL,
    "hypothesis" "text" NOT NULL,
    "variable" "text" NOT NULL,
    "channel" "text" DEFAULT 'organic'::"text" NOT NULL,
    "primary_metric" "text" NOT NULL,
    "min_sample" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "status" "text" DEFAULT 'planned'::"text" NOT NULL,
    "winner_brief_id" "uuid",
    "decision" "text",
    "decided_at" timestamp with time zone,
    "log_id" "uuid",
    "created_by_label" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "creative_tests_channel_check" CHECK (("channel" = ANY (ARRAY['organic'::"text", 'paid'::"text"]))),
    CONSTRAINT "creative_tests_hypothesis_len" CHECK ((("char_length"("hypothesis") >= 1) AND ("char_length"("hypothesis") <= 600))),
    CONSTRAINT "creative_tests_metric_check" CHECK (("primary_metric" = ANY (ARRAY['engagement_lift'::"text", 'engagement_rate'::"text", 'saves'::"text", 'comments'::"text", 'clicks'::"text", 'leads'::"text", 'hook_rate'::"text", 'hold_rate'::"text", 'ctr'::"text", 'cpa'::"text", 'roas'::"text"]))),
    CONSTRAINT "creative_tests_sample_object" CHECK (("jsonb_typeof"("min_sample") = 'object'::"text")),
    CONSTRAINT "creative_tests_status_check" CHECK (("status" = ANY (ARRAY['planned'::"text", 'running'::"text", 'decided'::"text", 'inconclusive'::"text"]))),
    CONSTRAINT "creative_tests_variable_check" CHECK (("variable" = ANY (ARRAY['hook'::"text", 'angle'::"text", 'format'::"text", 'persona'::"text", 'offer'::"text", 'cta'::"text", 'visual'::"text"])))
);

ALTER TABLE "public"."creative_tests" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."crm_contact_phone_candidates" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "contact_id" "uuid" NOT NULL,
    "phone_e164" "text" NOT NULL,
    "raw" "text",
    "phone_country" "text",
    "line_type" "text",
    "label" "text",
    "score" numeric,
    "source" "text" DEFAULT 'email_signature'::"text" NOT NULL,
    "source_message_id" "uuid",
    "applied" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."crm_contact_phone_candidates" OWNER TO "postgres";

ALTER TABLE "public"."crm_contact_phones" ADD COLUMN IF NOT EXISTS phone_source text;

ALTER TABLE "public"."crm_contact_phones" ADD COLUMN IF NOT EXISTS source_message_id uuid;

ALTER TABLE "public"."crm_message_queue" ADD COLUMN IF NOT EXISTS cancel_on_reply boolean DEFAULT FALSE NOT NULL;

ALTER TABLE "public"."crm_message_queue" ADD COLUMN IF NOT EXISTS cancelled_reason text;

ALTER TABLE "public"."crm_message_queue" ADD COLUMN IF NOT EXISTS cancelled_at timestamp with time zone;

CREATE TABLE IF NOT EXISTS "public"."customer_reviews" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "competitor_id" "uuid",
    "scrape_id" "uuid",
    "platform" "text" NOT NULL,
    "whose" "text" DEFAULT 'competitor'::"text" NOT NULL,
    "subject" "text",
    "external_id" "text" NOT NULL,
    "rating" numeric(4,1),
    "title" "text",
    "body" "text" NOT NULL,
    "pros" "text",
    "cons" "text",
    "problems_solved" "text",
    "switched_from" "text",
    "reviewer_role" "text",
    "url" "text",
    "published_at" timestamp with time zone,
    "mined_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "customer_reviews_platform_check" CHECK (("platform" = ANY (ARRAY['trustpilot'::"text", 'g2'::"text", 'google_maps'::"text"]))),
    CONSTRAINT "customer_reviews_whose_check" CHECK (("whose" = ANY (ARRAY['own'::"text", 'competitor'::"text"])))
);

ALTER TABLE "public"."customer_reviews" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."cyber_lead_scan_queue" (
    "contact_id" "uuid" NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "domain" "text" NOT NULL,
    "source_message_id" "uuid",
    "attempts" integer DEFAULT 0 NOT NULL,
    "next_attempt_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "last_error" "text",
    "result" "jsonb",
    "done_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "listed_at" timestamp with time zone,
    "evidence_status" "text"
);

ALTER TABLE "public"."cyber_lead_scan_queue" OWNER TO "postgres";

COMMENT ON COLUMN "public"."cyber_lead_scan_queue"."evidence_status" IS 'listed | pending_secret | pending_scan | no_phish_message | not_hacked_mailbox | missing:<fields> | duplicate_email';

CREATE TABLE IF NOT EXISTS "public"."direct_meta_post_preparations" (
    "queue_id" "uuid" NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "account_id" "uuid" NOT NULL,
    "content_hash" "text" NOT NULL,
    "payload" "jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "direct_meta_post_preparations_content_hash_check" CHECK (("content_hash" ~ '^[0-9a-f]{64}$'::"text"))
);

ALTER TABLE "public"."direct_meta_post_preparations" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."direct_publishing_accounts" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "provider" "text" NOT NULL,
    "remote_id" "text" NOT NULL,
    "account_name" "text" NOT NULL,
    "access_token_encrypted" "text",
    "expires_at" timestamp with time zone NOT NULL,
    "disconnected_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "refresh_token_encrypted" "text",
    "youtube_can_comment" boolean DEFAULT false NOT NULL,
    "meta_business_id" "text",
    "meta_config_id" "text",
    "avatar_url" "text",
    "avatar_checked_at" timestamp with time zone,
    CONSTRAINT "direct_publishing_accounts_check" CHECK ((("disconnected_at" IS NOT NULL) OR ("access_token_encrypted" IS NOT NULL))),
    CONSTRAINT "direct_publishing_accounts_meta_ids_check" CHECK (((("provider" = ANY (ARRAY['facebook'::"text", 'instagram'::"text"])) AND ("remote_id" ~ '^[1-9][0-9]{0,31}$'::"text") AND ("meta_config_id" IS NOT NULL) AND ("meta_config_id" ~ '^[1-9][0-9]{0,31}$'::"text") AND (("provider" <> 'instagram'::"text") OR ("meta_business_id" IS NOT NULL)) AND (("meta_business_id" IS NULL) OR ("meta_business_id" ~ '^[1-9][0-9]{0,31}$'::"text"))) OR (("provider" <> ALL (ARRAY['facebook'::"text", 'instagram'::"text"])) AND ("meta_config_id" IS NULL) AND ("meta_business_id" IS NULL)))),
    CONSTRAINT "direct_publishing_accounts_provider_check" CHECK (("provider" = ANY (ARRAY['linkedin'::"text", 'youtube'::"text", 'facebook'::"text", 'instagram'::"text"]))),
    CONSTRAINT "direct_publishing_accounts_remote_id_check" CHECK (("remote_id" <> ''::"text")),
    CONSTRAINT "direct_publishing_accounts_youtube_comment_provider" CHECK ((("provider" = 'youtube'::"text") OR (NOT "youtube_can_comment")))
);

ALTER TABLE "public"."direct_publishing_accounts" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."direct_publishing_attempts" (
    "queue_id" "uuid" NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "outcome" "text" DEFAULT 'claimed'::"text" NOT NULL,
    "remote_post_id" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "direct_publishing_attempts_outcome_check" CHECK (("outcome" = ANY (ARRAY['claimed'::"text", 'published'::"text", 'unknown'::"text"])))
);

ALTER TABLE "public"."direct_publishing_attempts" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."direct_publishing_oauth_states" (
    "state_hash" "text" NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "provider" "text" NOT NULL,
    "expires_at" timestamp with time zone NOT NULL,
    "callback_started_at" timestamp with time zone,
    "completion_hash" "text",
    "account_payload_encrypted" "text",
    CONSTRAINT "direct_publishing_oauth_states_check" CHECK ((("completion_hash" IS NULL) = ("account_payload_encrypted" IS NULL))),
    CONSTRAINT "direct_publishing_oauth_states_provider_check" CHECK (("provider" = ANY (ARRAY['linkedin'::"text", 'linkedin_page'::"text", 'youtube'::"text", 'facebook'::"text", 'instagram'::"text"])))
);

ALTER TABLE "public"."direct_publishing_oauth_states" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."direct_youtube_first_comments" (
    "queue_id" "uuid" NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "account_id" "uuid" NOT NULL,
    "video_id" "text" NOT NULL,
    "body" "text" NOT NULL,
    "state" "text" DEFAULT 'queued'::"text" NOT NULL,
    "due_at" timestamp with time zone NOT NULL,
    "lease_token" "uuid",
    "lease_until" timestamp with time zone DEFAULT '-infinity'::timestamp with time zone NOT NULL,
    "attempts" integer DEFAULT 0 NOT NULL,
    "comment_id" "text",
    CONSTRAINT "direct_youtube_first_comments_attempts_check" CHECK (("attempts" >= 0)),
    CONSTRAINT "direct_youtube_first_comments_body_check" CHECK ((("char_length"("btrim"("body")) >= 1) AND ("char_length"("btrim"("body")) <= 10000))),
    CONSTRAINT "direct_youtube_first_comments_state_check" CHECK (("state" = ANY (ARRAY['queued'::"text", 'sending'::"text", 'posted'::"text", 'failed'::"text", 'unknown'::"text"]))),
    CONSTRAINT "direct_youtube_first_comments_video_id_check" CHECK (("video_id" ~ '^[A-Za-z0-9_-]{11}$'::"text"))
);

ALTER TABLE "public"."direct_youtube_first_comments" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."direct_youtube_transfers" (
    "queue_id" "uuid" NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "state" "text" DEFAULT 'uploading'::"text" NOT NULL,
    "session_encrypted" "text",
    "bytes_sent" bigint DEFAULT 0 NOT NULL,
    "total_bytes" bigint,
    "final_attempted" boolean DEFAULT false NOT NULL,
    "video_id" "text",
    "lease_token" "uuid",
    "lease_expires_at" timestamp with time zone DEFAULT '-infinity'::timestamp with time zone NOT NULL,
    "next_attempt_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "direct_youtube_transfers_bytes_sent_check" CHECK (("bytes_sent" >= 0)),
    CONSTRAINT "direct_youtube_transfers_check" CHECK ((("total_bytes" IS NULL) OR ("bytes_sent" <= "total_bytes"))),
    CONSTRAINT "direct_youtube_transfers_check1" CHECK ((("state" <> ALL (ARRAY['processing'::"text", 'scheduled'::"text", 'published'::"text"])) OR ("video_id" IS NOT NULL))),
    CONSTRAINT "direct_youtube_transfers_state_check" CHECK (("state" = ANY (ARRAY['uploading'::"text", 'processing'::"text", 'scheduled'::"text", 'published'::"text", 'failed'::"text"]))),
    CONSTRAINT "direct_youtube_transfers_total_bytes_check" CHECK (("total_bytes" > 0)),
    CONSTRAINT "direct_youtube_transfers_video_id_check" CHECK (("video_id" ~ '^[A-Za-z0-9_-]{11}$'::"text"))
);

ALTER TABLE "public"."direct_youtube_transfers" OWNER TO "postgres";

ALTER TABLE "public"."email_domain_probes" DROP CONSTRAINT IF EXISTS "email_domain_probes_outcome_check";

ALTER TABLE "public"."email_tool_connections" DROP CONSTRAINT IF EXISTS "email_tool_connections_tool_type_check";

ALTER TABLE "public"."email_tool_connections" ADD COLUMN IF NOT EXISTS external_workspace_id text;

ALTER TABLE "public"."email_tool_connections" ADD COLUMN IF NOT EXISTS external_workspace_name text;

ALTER TABLE "public"."email_tool_connections" ADD COLUMN IF NOT EXISTS webhook_token text;

ALTER TABLE "public"."email_tool_connections" ADD COLUMN IF NOT EXISTS webhook_secret_encrypted text;

ALTER TABLE "public"."email_tool_connections" ADD COLUMN IF NOT EXISTS external_webhook_id text;

ALTER TABLE "public"."email_tool_connections" ADD COLUMN IF NOT EXISTS webhook_last_received_at timestamp with time zone;

ALTER TABLE "public"."email_tool_connections" ADD COLUMN IF NOT EXISTS last_alert jsonb;

ALTER TABLE "public"."email_tool_connections" ADD CONSTRAINT email_tool_connections_tool_type_check CHECK (CAST(tool_type AS text) = ANY(ARRAY[CAST('smartlead' AS text), CAST('instantly' AS text), CAST('successai' AS text), CAST('notion' AS text), CAST('plusvibe' AS text)]));

CREATE TABLE IF NOT EXISTS "public"."gtm_campaign_plans" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "plan_key" "text" NOT NULL,
    "plan" "jsonb" NOT NULL,
    "artifacts" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "gtm_campaign_plans_plan_key_check" CHECK ((("length"("plan_key") >= 1) AND ("length"("plan_key") <= 180)))
);

ALTER TABLE "public"."gtm_campaign_plans" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."import_queue_settings" (
    "id" boolean DEFAULT true NOT NULL,
    "max_running" integer DEFAULT 6 NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "import_queue_settings_id_check" CHECK ("id"),
    CONSTRAINT "import_queue_settings_max_running_check" CHECK (("max_running" > 0))
);

ALTER TABLE "public"."import_queue_settings" OWNER TO "postgres";

ALTER TABLE "public"."lb_discovered_companies" ADD COLUMN IF NOT EXISTS icp_score integer;

ALTER TABLE "public"."lb_discovered_companies" ADD COLUMN IF NOT EXISTS icp_reasoning text;

ALTER TABLE "public"."lead_handoffs" DROP CONSTRAINT IF EXISTS "lead_handoffs_tool_type_check";

ALTER TABLE "public"."lead_handoffs" ADD CONSTRAINT lead_handoffs_tool_type_check CHECK (CAST(tool_type AS text) = ANY(ARRAY[CAST('smartlead' AS text), CAST('instantly' AS text), CAST('successai' AS text), CAST('leadconnector' AS text), CAST('plusvibe' AS text)]));

ALTER TABLE "public"."lead_list_processing_policies" DROP CONSTRAINT IF EXISTS "lead_list_processing_email_provider_chain_valid";

ALTER TABLE "public"."lead_list_processing_policies" ADD CONSTRAINT lead_list_processing_email_provider_chain_valid CHECK (email_provider_chain <@ ARRAY[CAST('apollo' AS text), CAST('hunter' AS text), CAST('prospeo' AS text), CAST('moltsets' AS text), CAST('quickenrich' AS text), CAST('blitzapi' AS text), CAST('getleads' AS text)]);

ALTER TABLE "public"."lead_list_processing_provider_attempts" DROP CONSTRAINT IF EXISTS "lead_list_processing_provider_attempts_provider_check";

ALTER TABLE "public"."lead_list_processing_provider_attempts" ADD CONSTRAINT lead_list_processing_provider_attempts_provider_check CHECK (provider = ANY(ARRAY[CAST('apollo' AS text), CAST('hunter' AS text), CAST('prospeo' AS text), CAST('moltsets' AS text), CAST('quickenrich' AS text), CAST('blitzapi' AS text), CAST('getleads' AS text)]));

COMMENT ON COLUMN "public"."lead_list_sources"."account_id" IS 'Unused since 2026-11-13: watchers scrape with Apify, not a LinkedIn account.';

ALTER TABLE "public"."lead_lists" DROP CONSTRAINT IF EXISTS "lead_lists_source_type_check";

ALTER TABLE "public"."lead_lists" ADD CONSTRAINT lead_lists_source_type_check CHECK (CAST(source_type AS text) = ANY(ARRAY[CAST('manual' AS text), CAST('csv' AS text), CAST('linkedin_search' AS text), CAST('event' AS text), CAST('post_reactors' AS text), CAST('smart' AS text), CAST('apify_leads_finder' AS text), CAST('pool_export' AS text), CAST('pool_search' AS text), CAST('signal' AS text), CAST('discovery_pack' AS text), CAST('table' AS text)]));

ALTER TABLE "public"."unipile_campaigns" ADD COLUMN IF NOT EXISTS landing_page_url text;

ALTER TABLE "public"."unipile_campaigns" ADD COLUMN IF NOT EXISTS auto_add_page_ids text[];

ALTER TABLE "public"."unipile_campaigns" ADD COLUMN IF NOT EXISTS workflow_id uuid;

ALTER TABLE "public"."unipile_campaigns" ADD COLUMN IF NOT EXISTS table_id uuid;

COMMENT ON COLUMN "public"."unipile_campaigns"."auto_add_page_ids" IS 'LinkedIn organization ids (or ''profile'') whose new posts this auto-add campaign watches. NULL/empty = all posts from the account, except pages claimed by scoped campaigns.';

CREATE TABLE IF NOT EXISTS "public"."linkedin_creative_findings" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "source_key" "text" NOT NULL,
    "kind" "text" NOT NULL,
    "title" "text" NOT NULL,
    "url" "text",
    "reason" "text" NOT NULL,
    "action" "text" NOT NULL,
    "detected_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "thumbnail" "jsonb",
    "thumbnail_expires_at" timestamp with time zone,
    CONSTRAINT "linkedin_creative_findings_kind_check" CHECK (("kind" = ANY (ARRAY['own'::"text", 'watchlist'::"text"])))
);

ALTER TABLE "public"."linkedin_creative_findings" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."linkedin_creative_scan_settings" (
    "organization_id" "uuid" NOT NULL,
    "enabled" boolean DEFAULT false NOT NULL,
    "urls" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "next_run_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "next_owned_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "last_run_at" timestamp with time zone,
    "last_error" "text",
    "owned_error" "text",
    "last_manual_at" timestamp with time zone,
    "lease_id" "uuid",
    "lease_until" timestamp with time zone,
    "lease_full_scan" boolean DEFAULT false NOT NULL,
    CONSTRAINT "linkedin_creative_scan_watchlist_limit" CHECK (("cardinality"("urls") <= 5))
);

ALTER TABLE "public"."linkedin_creative_scan_settings" OWNER TO "postgres";

ALTER TABLE "public"."linkedin_import_jobs" ALTER COLUMN "account_id" DROP NOT NULL;

COMMENT ON COLUMN "public"."linkedin_import_jobs"."account_id" IS 'Unipile LinkedIn account for search/sales_nav/event imports. NULL for post_reactors/post_commenters, which scrape with Apify.';

CREATE TABLE IF NOT EXISTS "public"."linkedin_lead_magnet_public_backfill" (
    "lead_id" "uuid" NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "sender_account_id" "uuid" NOT NULL,
    "post_id" "uuid" NOT NULL,
    "comment_id" "text" NOT NULL,
    "state" "text" NOT NULL,
    "claimed_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "reaction_confirmed" boolean DEFAULT false NOT NULL,
    "reply_id" "text",
    "reason" "text",
    CONSTRAINT "linkedin_lead_magnet_public_backfill_state_check" CHECK (("state" = ANY (ARRAY['claimed'::"text", 'liked'::"text", 'complete'::"text", 'review'::"text"])))
);

ALTER TABLE "public"."linkedin_lead_magnet_public_backfill" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."linkedin_received_requests" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "account_id" "uuid" NOT NULL,
    "request_id" "text" NOT NULL,
    "sender_provider_id" "text",
    "sender_public_id" "text",
    "sender_name" "text",
    "sender_headline" "text",
    "sender_linkedin_url" "text",
    "invitation_message" "text",
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "seen_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "handled_at" timestamp with time zone,
    CONSTRAINT "linkedin_received_requests_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'accepted'::"text", 'declined'::"text"])))
);

ALTER TABLE "public"."linkedin_received_requests" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."list_columns" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "list_id" "uuid" NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "key" "text" NOT NULL,
    "name" "text" NOT NULL,
    "type" "text" DEFAULT 'text'::"text" NOT NULL,
    "config" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    "width" integer,
    "hidden" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "list_columns_cross_table_route_manual_only" CHECK ((("type" <> 'enrichment'::"text") OR (("config" ->> 'kind'::"text") IS DISTINCT FROM 'table_route'::"text") OR ((("config" ->> 'auto_run'::"text") IS DISTINCT FROM 'true'::"text") AND (("config" ->> 'auto_run_from_start'::"text") IS DISTINCT FROM 'true'::"text")))),
    CONSTRAINT "list_columns_http_manual_only" CHECK ((("type" <> 'enrichment'::"text") OR (("config" ->> 'kind'::"text") IS DISTINCT FROM 'http_request'::"text") OR (("config" ->> 'auto_run'::"text") IS DISTINCT FROM 'true'::"text"))),
    CONSTRAINT "list_columns_type_check" CHECK (("type" = ANY (ARRAY['text'::"text", 'number'::"text", 'url'::"text", 'email'::"text", 'phone'::"text", 'boolean'::"text", 'enrichment'::"text", 'waterfall'::"text", 'ai'::"text", 'agent'::"text", 'signal'::"text", 'formula'::"text"])))
);

ALTER TABLE "public"."list_columns" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."list_rows" (
    "id" bigint NOT NULL,
    "list_id" "uuid" NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "data" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "cell_meta" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "dedupe_key" "text" DEFAULT ("gen_random_uuid"())::"text" NOT NULL,
    "contact_id" "uuid",
    "import_job_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "webhook_data_keys" "text"[]
);

ALTER TABLE "public"."list_rows" OWNER TO "postgres";

ALTER TABLE "public"."list_rows" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."list_rows_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE IF NOT EXISTS "public"."messaging_registrations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "api_key_id" "uuid" NOT NULL,
    "kind" "text" NOT NULL,
    "brand_type" "text",
    "status" "text" DEFAULT 'draft'::"text" NOT NULL,
    "step" "text",
    "form" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "sender_ids" "uuid"[] DEFAULT '{}'::"uuid"[] NOT NULL,
    "twilio" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "last_error" "text",
    "errors" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "fees_acknowledged_at" timestamp with time zone,
    "submitted_at" timestamp with time zone,
    "approved_at" timestamp with time zone,
    "last_checked_at" timestamp with time zone,
    "next_check_at" timestamp with time zone,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "messaging_registrations_brand_type_check" CHECK ((("brand_type" IS NULL) OR ("brand_type" = ANY (ARRAY['low_volume_standard'::"text", 'standard'::"text"])))),
    CONSTRAINT "messaging_registrations_kind_check" CHECK (("kind" = ANY (ARRAY['a2p_10dlc'::"text", 'toll_free'::"text"]))),
    CONSTRAINT "messaging_registrations_status_check" CHECK (("status" = ANY (ARRAY['draft'::"text", 'submitting'::"text", 'in_review'::"text", 'action_needed'::"text", 'approved'::"text", 'failed'::"text", 'cancelled'::"text"])))
);

ALTER TABLE "public"."messaging_registrations" OWNER TO "postgres";

ALTER TABLE "public"."messaging_senders" ADD COLUMN IF NOT EXISTS registration_status text;

ALTER TABLE "public"."messaging_senders" ADD COLUMN IF NOT EXISTS registration_detail text;

ALTER TABLE "public"."messaging_senders" ADD COLUMN IF NOT EXISTS registration_id uuid;

ALTER TABLE "public"."messaging_senders" ADD CONSTRAINT messaging_senders_registration_status_check CHECK (registration_status IS NULL OR registration_status = ANY(ARRAY[CAST('not_required' AS text), CAST('registered' AS text), CAST('in_review' AS text), CAST('needs_registration' AS text), CAST('failed' AS text)]));

COMMENT ON COLUMN "public"."messaging_senders"."registration_status" IS 'US carrier registration (A2P 10DLC for US long codes, toll-free verification for toll-free numbers). NULL = not checked yet.';

CREATE TABLE IF NOT EXISTS "public"."meta_ads_oauth_states" (
    "state" "text" NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "expires_at" timestamp with time zone NOT NULL,
    "capability" "text" DEFAULT 'reporting'::"text" NOT NULL,
    CONSTRAINT "meta_ads_oauth_states_capability_check" CHECK (("capability" = ANY (ARRAY['reporting'::"text", 'campaigns'::"text", 'leads'::"text", 'comments'::"text"])))
);

ALTER TABLE "public"."meta_ads_oauth_states" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."meta_lead_import_receipts" (
    "organization_id" "uuid" NOT NULL,
    "meta_lead_id" "text" NOT NULL,
    "contact_id" "uuid" NOT NULL,
    "imported_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "meta_lead_import_receipts_meta_lead_id_check" CHECK (("meta_lead_id" ~ '^[0-9]{1,32}$'::"text"))
);

ALTER TABLE "public"."meta_lead_import_receipts" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."meta_page_connections" (
    "organization_id" "uuid" NOT NULL,
    "capability" "text" NOT NULL,
    "access_token_encrypted" "text" NOT NULL,
    "token_expires_at" timestamp with time zone,
    "connected_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "meta_page_connections_capability_check" CHECK (("capability" = ANY (ARRAY['leads'::"text", 'comments'::"text"])))
);

ALTER TABLE "public"."meta_page_connections" OWNER TO "postgres";

ALTER TABLE "public"."organization_settings" ADD COLUMN IF NOT EXISTS cyber_leads_enabled boolean DEFAULT FALSE NOT NULL;

ALTER TABLE "public"."organization_settings" ADD COLUMN IF NOT EXISTS cyber_leads_list_id uuid;

COMMENT ON COLUMN "public"."organization_settings"."cyber_leads_enabled" IS 'detect-compromised-senders: scan hacked-mailbox senders with CyberScore Labs and store the grade on the contact.';

COMMENT ON COLUMN "public"."organization_settings"."cyber_leads_list_id" IS 'Lead list detect-compromised-senders adds hacked-mailbox contacts to once their evidence fields are complete.';

ALTER TABLE "public"."organizations" ADD COLUMN IF NOT EXISTS extra_unipile_seats integer DEFAULT 0 NOT NULL;

ALTER TABLE "public"."organizations" ADD COLUMN IF NOT EXISTS unipile_seat_subscription_id text;

COMMENT ON COLUMN "public"."organizations"."extra_unipile_seats" IS 'Number of paid extra platform-managed Unipile sender seats ($15/mo each) on top of the 1 included seat.';

COMMENT ON COLUMN "public"."organizations"."unipile_seat_subscription_id" IS 'Stripe subscription ID for extra Unipile sender seats.';

CREATE TABLE IF NOT EXISTS "public"."phishing_scan_state" (
    "id" "text" NOT NULL,
    "watermark" timestamp with time zone,
    "last_run_at" timestamp with time zone,
    "last_result" "jsonb",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."phishing_scan_state" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."plusvibe_campaign_links" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "connection_id" "uuid" NOT NULL,
    "sequence_id" "uuid",
    "external_campaign_id" "text" NOT NULL,
    "campaign_name" "text",
    "last_synced_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "sync_warnings" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."plusvibe_campaign_links" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."plusvibe_webhook_events" (
    "event_id" "text" NOT NULL,
    "connection_id" "uuid",
    "organization_id" "uuid" NOT NULL,
    "webhook_event" "text" NOT NULL,
    "status" "text" DEFAULT 'received'::"text" NOT NULL,
    "error_message" "text",
    "payload" "jsonb",
    "received_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "processed_at" timestamp with time zone,
    "attempts" integer DEFAULT 0 NOT NULL,
    CONSTRAINT "plusvibe_webhook_events_status_check" CHECK (("status" = ANY (ARRAY['received'::"text", 'processed'::"text", 'ignored'::"text", 'failed'::"text"])))
);

ALTER TABLE "public"."plusvibe_webhook_events" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."postshiba_connection_clusters" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "connection_id" "uuid" NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "cluster_id" "text" NOT NULL,
    "cluster_name" "text",
    "cluster_plan" "text",
    "cluster_classification" "text",
    "emails_per_day" integer,
    "emails_per_hour" integer,
    "smtp_endpoint" "text",
    "smtp_credential_id" "text",
    "smtp_username" "text",
    "smtp_password_encrypted" "text",
    "status" "text" DEFAULT 'active'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "postshiba_connection_clusters_status_check" CHECK (("status" = ANY (ARRAY['active'::"text", 'missing'::"text"])))
);

ALTER TABLE "public"."postshiba_connection_clusters" OWNER TO "postgres";

ALTER TABLE "public"."provisioning_jobs" ADD COLUMN IF NOT EXISTS build_state jsonb DEFAULT CAST('{}' AS jsonb) NOT NULL;

CREATE MATERIALIZED VIEW "public"."public_signal_eligible_people_cache" AS
 SELECT "company_key",
    "person_id",
    "full_name",
    "title",
    "linkedin_url",
    "photo_url",
    "email",
    "email_status",
    "seniority_rank",
    "enriched_at",
    "person_domain",
    "company_domain",
    "person_rank",
    "company_people_count"
   FROM "public"."public_signal_eligible_people"
  WITH NO DATA;

ALTER MATERIALIZED VIEW "public"."public_signal_eligible_people_cache" OWNER TO "postgres";

COMMENT ON MATERIALIZED VIEW "public"."public_signal_eligible_people_cache" IS 'Precomputed public_signal_eligible_people for the /signals feed (the view costs ~0.7s per call). Refreshed by cron refresh-public-signal-people-cache every 5 min. Holds emails: never grant to anon/authenticated.';

ALTER TABLE "public"."publish_queue" DROP CONSTRAINT IF EXISTS "publish_queue_status_check";

ALTER TABLE "public"."publish_queue" ADD CONSTRAINT publish_queue_status_check CHECK (status = ANY(ARRAY[CAST('open' AS text), CAST('draft' AS text), CAST('pending' AS text), CAST('publishing' AS text), CAST('published' AS text), CAST('failed' AS text), CAST('skipped' AS text)]));

CREATE TABLE IF NOT EXISTS "public"."skool_claim_codes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "email" "text" NOT NULL,
    "code_hash" "text" NOT NULL,
    "attempts" integer DEFAULT 0 NOT NULL,
    "expires_at" timestamp with time zone NOT NULL,
    "consumed_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "skool_claim_codes_email_check" CHECK (("email" = "lower"("btrim"("email"))))
);

ALTER TABLE "public"."skool_claim_codes" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."skool_members" (
    "email" "text" NOT NULL,
    "community_slug" "text",
    "status" "text" DEFAULT 'active'::"text" NOT NULL,
    "source_event" "text",
    "first_seen_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "raw" "jsonb",
    "claimed_organization_id" "uuid",
    "claimed_at" timestamp with time zone,
    CONSTRAINT "skool_members_email_check" CHECK (("email" = "lower"("btrim"("email")))),
    CONSTRAINT "skool_members_status_check" CHECK (("status" = ANY (ARRAY['active'::"text", 'churned'::"text"])))
);

ALTER TABLE "public"."skool_members" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."table_configuration_versions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "list_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "columns" "jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid" DEFAULT "auth"."uid"(),
    CONSTRAINT "table_configuration_versions_columns_check" CHECK ((("jsonb_typeof"("columns") = 'array'::"text") AND ("octet_length"(("columns")::"text") <= 1048576))),
    CONSTRAINT "table_configuration_versions_name_check" CHECK ((("char_length"("btrim"("name")) >= 1) AND ("char_length"("btrim"("name")) <= 120)))
);

ALTER TABLE "public"."table_configuration_versions" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."table_dedupe_rules" (
    "list_id" "uuid" NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "column_id" "uuid" NOT NULL
);

ALTER TABLE "public"."table_dedupe_rules" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."table_dependency_reruns" (
    "column_id" "uuid" NOT NULL,
    "row_id" bigint NOT NULL,
    "run_id" "uuid"
);

ALTER TABLE "public"."table_dependency_reruns" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."table_http_attempts" (
    "run_id" "uuid" NOT NULL,
    "row_id" bigint NOT NULL,
    "column_id" "uuid" NOT NULL,
    "started_at" timestamp with time zone DEFAULT "clock_timestamp"() NOT NULL,
    "result" "jsonb"
);

ALTER TABLE "public"."table_http_attempts" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."table_http_credentials" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "origin" "text" NOT NULL,
    "header_names" "text"[] NOT NULL,
    "encrypted_value" "text" NOT NULL,
    "kind" "text" DEFAULT 'headers'::"text" NOT NULL,
    CONSTRAINT "table_http_credentials_kind_check" CHECK (("kind" = ANY (ARRAY['headers'::"text", 'jwt'::"text"])))
);

ALTER TABLE "public"."table_http_credentials" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."table_http_import_states" (
    "job_id" "uuid" NOT NULL,
    "config" "jsonb" NOT NULL,
    "selected_fields" "text"[],
    "next_request" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "seen_fingerprints" "text"[] DEFAULT ARRAY[]::"text"[] NOT NULL,
    "refresh_mode" "text",
    "identity_field" "text",
    CONSTRAINT "table_http_import_states_refresh_mode_check" CHECK (("refresh_mode" = ANY (ARRAY['append'::"text", 'upsert'::"text"])))
);

ALTER TABLE "public"."table_http_import_states" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."table_http_refresh_identities" (
    "list_id" "uuid" NOT NULL,
    "identity_field_hash" "text" NOT NULL,
    "identity_hash" "text" NOT NULL,
    "row_id" bigint NOT NULL
);

ALTER TABLE "public"."table_http_refresh_identities" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."table_saved_views" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "list_id" "uuid" NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "settings" "jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "table_saved_views_name_check" CHECK ((("char_length"("btrim"("name")) >= 1) AND ("char_length"("btrim"("name")) <= 100))),
    CONSTRAINT "table_saved_views_settings_check" CHECK ((("jsonb_typeof"("settings") = 'object'::"text") AND ("octet_length"(("settings")::"text") <= 32768)))
);

ALTER TABLE "public"."table_saved_views" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."table_source_refreshes" (
    "list_id" "uuid" NOT NULL,
    "schedule" "text" NOT NULL,
    "mode" "text" NOT NULL,
    "identity_field" "text" NOT NULL,
    "identity_initialized" boolean DEFAULT false NOT NULL,
    "max_rows" integer NOT NULL,
    "next_refresh_at" timestamp with time zone,
    CONSTRAINT "table_source_refreshes_max_rows_check" CHECK ((("max_rows" >= 1) AND ("max_rows" <= 50000))),
    CONSTRAINT "table_source_refreshes_mode_check" CHECK (("mode" = ANY (ARRAY['append'::"text", 'upsert'::"text"]))),
    CONSTRAINT "table_source_refreshes_schedule_check" CHECK (("schedule" = ANY (ARRAY['off'::"text", 'hourly'::"text", 'daily'::"text", 'weekly'::"text", 'biweekly'::"text", 'monthly'::"text", 'quarterly'::"text"])))
);

ALTER TABLE "public"."table_source_refreshes" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."table_waterfall_presets" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "kind" "text" NOT NULL,
    "providers" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "steps" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "stop_on_error" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "table_waterfall_presets_check" CHECK (((("kind" = 'custom'::"text") AND (("cardinality"("steps") >= 1) AND ("cardinality"("steps") <= 5)) AND ("cardinality"("providers") = 0)) OR (("kind" = ANY (ARRAY['email'::"text", 'phone'::"text"])) AND (("cardinality"("providers") >= 1) AND ("cardinality"("providers") <= 12)) AND ("cardinality"("steps") = 0) AND (NOT "stop_on_error")))),
    CONSTRAINT "table_waterfall_presets_kind_check" CHECK (("kind" = ANY (ARRAY['email'::"text", 'phone'::"text", 'custom'::"text"]))),
    CONSTRAINT "table_waterfall_presets_name_check" CHECK ((("char_length"("btrim"("name")) >= 1) AND ("char_length"("btrim"("name")) <= 100)))
);

ALTER TABLE "public"."table_waterfall_presets" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."table_webhooks" (
    "list_id" "uuid" NOT NULL,
    "secret_hash" "text",
    "last_received_at" timestamp with time zone,
    "rate_window" timestamp with time zone,
    "rate_count" integer DEFAULT 0 NOT NULL,
    CONSTRAINT "table_webhooks_secret_hash_check" CHECK (("secret_hash" ~ '^[0-9a-f]{64}$'::"text"))
);

ALTER TABLE "public"."table_webhooks" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."table_workflow_presets" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "kind" "text" NOT NULL,
    "name" "text" NOT NULL,
    "definition" "jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid" DEFAULT "auth"."uid"(),
    CONSTRAINT "table_workflow_presets_check" CHECK (((("kind" = 'function'::"text") AND ("jsonb_typeof"("definition") = 'string'::"text") AND ("char_length"(("definition" #>> '{}'::"text"[])) <= 2048)) OR (("kind" = 'template'::"text") AND ("jsonb_typeof"("definition") = 'array'::"text")))),
    CONSTRAINT "table_workflow_presets_definition_check" CHECK (("octet_length"(("definition")::"text") <= 524288)),
    CONSTRAINT "table_workflow_presets_kind_check" CHECK (("kind" = ANY (ARRAY['function'::"text", 'template'::"text"]))),
    CONSTRAINT "table_workflow_presets_name_check" CHECK ((("char_length"("btrim"("name")) >= 1) AND ("char_length"("btrim"("name")) <= 120)))
);

ALTER TABLE "public"."table_workflow_presets" OWNER TO "postgres";

ALTER TABLE "public"."unipile_monitored_posts" ADD COLUMN IF NOT EXISTS linkedin_page_id text;

ALTER TABLE "public"."unipile_monitored_posts" ADD COLUMN IF NOT EXISTS comments_checked_at timestamp with time zone;

ALTER TABLE "public"."unipile_monitored_posts" ADD COLUMN IF NOT EXISTS comments_counter_seen integer;

ALTER TABLE "public"."unipile_monitored_posts" ADD COLUMN IF NOT EXISTS comments_count integer;

COMMENT ON COLUMN "public"."unipile_monitored_posts"."linkedin_page_id" IS 'LinkedIn organization id of the company page the post went out on; NULL = the member''s own feed.';

COMMENT ON COLUMN "public"."unipile_monitored_posts"."comments_counter_seen" IS 'comments_counter from the last listing of the place''s posts (unipile-poll-comments).';

COMMENT ON COLUMN "public"."unipile_monitored_posts"."comments_count" IS 'comments_counter as of the last successful comment read; a read is due while comments_counter_seen is higher.';

CREATE TABLE IF NOT EXISTS "public"."vc_firms" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "name_key" "text" NOT NULL,
    "domain" "text",
    "portfolio_url" "text",
    "team_url" "text",
    "scrape_status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "scrape_error" "text",
    "last_scraped_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "vc_firms_scrape_status_check" CHECK (("scrape_status" = ANY (ARRAY['pending'::"text", 'done'::"text", 'no_site'::"text", 'failed'::"text"])))
);

ALTER TABLE "public"."vc_firms" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."vc_people" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "firm_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "title" "text",
    "seniority" "text" DEFAULT 'other'::"text" NOT NULL,
    "linkedin_url" "text",
    "profile_url" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "vc_people_seniority_check" CHECK (("seniority" = ANY (ARRAY['analyst'::"text", 'associate'::"text", 'principal'::"text", 'venture_partner'::"text", 'partner'::"text", 'other'::"text"])))
);

ALTER TABLE "public"."vc_people" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."vc_portfolio_companies" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "firm_id" "uuid" NOT NULL,
    "company_name" "text" NOT NULL,
    "domain" "text",
    "status" "text" DEFAULT 'active'::"text" NOT NULL,
    "description" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "vc_portfolio_companies_status_check" CHECK (("status" = ANY (ARRAY['active'::"text", 'exited'::"text", 'unknown'::"text"])))
);

ALTER TABLE "public"."vc_portfolio_companies" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."voc_snippets" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "quote" "text" NOT NULL,
    "kind" "text" NOT NULL,
    "source" "text" DEFAULT 'manual'::"text" NOT NULL,
    "source_ref" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "icp_id" "uuid",
    "product_id" "uuid",
    "tags" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "created_by_label" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "voc_snippets_kind_check" CHECK (("kind" = ANY (ARRAY['pain'::"text", 'desire'::"text", 'objection'::"text", 'trigger'::"text", 'phrase'::"text", 'proof'::"text", 'alternative'::"text"]))),
    CONSTRAINT "voc_snippets_quote_len" CHECK ((("char_length"("quote") >= 3) AND ("char_length"("quote") <= 1000))),
    CONSTRAINT "voc_snippets_ref_object" CHECK (("jsonb_typeof"("source_ref") = 'object'::"text")),
    CONSTRAINT "voc_snippets_source_check" CHECK (("source" = ANY (ARRAY['inbox'::"text", 'comment'::"text", 'review'::"text", 'call'::"text", 'survey'::"text", 'reddit'::"text", 'ad_comment'::"text", 'social'::"text", 'manual'::"text"])))
);

ALTER TABLE "public"."voc_snippets" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."workflow_run_steps" (
    "id" bigint NOT NULL,
    "run_id" "uuid" NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "node_id" "text" NOT NULL,
    "node_type" "text" NOT NULL,
    "label" "text",
    "status" "text" NOT NULL,
    "input" "jsonb",
    "output" "jsonb",
    "error" "text",
    "ms" integer,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "workflow_run_steps_status_check" CHECK (("status" = ANY (ARRAY['done'::"text", 'failed'::"text", 'skipped'::"text", 'waiting'::"text"])))
);

ALTER TABLE "public"."workflow_run_steps" OWNER TO "postgres";

ALTER TABLE "public"."workflow_run_steps" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."workflow_run_steps_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE IF NOT EXISTS "public"."workflow_versions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "workflow_id" "uuid" NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "version" integer NOT NULL,
    "graph" "jsonb" NOT NULL,
    "note" "text",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."workflow_versions" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."workflows" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "graph" "jsonb" DEFAULT '{"edges": [], "nodes": []}'::"jsonb" NOT NULL,
    "status" "text" DEFAULT 'draft'::"text" NOT NULL,
    "live_version" integer,
    "trigger_type" "text" DEFAULT 'manual'::"text" NOT NULL,
    "trigger_list_id" "uuid",
    "webhook_token" "text" DEFAULT ("replace"(("gen_random_uuid"())::"text", '-'::"text", ''::"text") || "replace"(("gen_random_uuid"())::"text", '-'::"text", ''::"text")) NOT NULL,
    "archived_at" timestamp with time zone,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "workflows_status_check" CHECK (("status" = ANY (ARRAY['draft'::"text", 'live'::"text", 'paused'::"text"]))),
    CONSTRAINT "workflows_trigger_type_check" CHECK (("trigger_type" = ANY (ARRAY['manual'::"text", 'list_member_added'::"text", 'webhook'::"text", 'signal'::"text", 'comment_keyword'::"text", 'linkedin_connection_request'::"text"])))
);

ALTER TABLE "public"."workflows" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."workspace_competitors" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "domain" "text" NOT NULL,
    "name" "text",
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "workspace_competitors_notes_len" CHECK ((("notes" IS NULL) OR ("char_length"("notes") <= 1000)))
);

ALTER TABLE "public"."workspace_competitors" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."workspace_context_sections" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "slug" "text" NOT NULL,
    "title" "text",
    "content" "text" DEFAULT ''::"text" NOT NULL,
    "is_custom" boolean DEFAULT false NOT NULL,
    "updated_by_label" "text",
    "updated_by_user_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "workspace_context_sections_content_len" CHECK (("char_length"("content") <= 6000)),
    CONSTRAINT "workspace_context_sections_slug_check" CHECK (("slug" ~ '^[a-z0-9][a-z0-9_-]{1,47}$'::"text")),
    CONSTRAINT "workspace_context_sections_title_len" CHECK ((("title" IS NULL) OR ("char_length"("title") <= 80)))
);

ALTER TABLE "public"."workspace_context_sections" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."workspace_log" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "organization_id" "uuid" NOT NULL,
    "kind" "text" NOT NULL,
    "summary" "text" NOT NULL,
    "tags" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "refs" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "created_by_label" "text",
    "created_by_user_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "workspace_log_kind_check" CHECK (("kind" = ANY (ARRAY['research'::"text", 'learning'::"text", 'decision'::"text"]))),
    CONSTRAINT "workspace_log_refs_object" CHECK (("jsonb_typeof"("refs") = 'object'::"text")),
    CONSTRAINT "workspace_log_summary_len" CHECK ((("char_length"("summary") >= 1) AND ("char_length"("summary") <= 1000)))
);

ALTER TABLE "public"."workspace_log" OWNER TO "postgres";

ALTER TABLE ONLY "aca_magnet_internal"."actions"
    ADD CONSTRAINT "actions_pkey" PRIMARY KEY ("lead_id", "action_key");

ALTER TABLE ONLY "aca_magnet_internal"."actions"
    ADD CONSTRAINT "actions_queue_id_key" UNIQUE ("queue_id");

ALTER TABLE ONLY "aca_magnet_internal"."conversation_jobs"
    ADD CONSTRAINT "conversation_jobs_lead_id_action_key_key" UNIQUE ("lead_id", "action_key");

ALTER TABLE ONLY "aca_magnet_internal"."conversation_jobs"
    ADD CONSTRAINT "conversation_jobs_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "aca_magnet_internal"."pilots"
    ADD CONSTRAINT "pilots_pkey" PRIMARY KEY ("campaign_id");

ALTER TABLE ONLY "aca_magnet_internal"."qualifications"
    ADD CONSTRAINT "qualifications_pkey" PRIMARY KEY ("lead_id");

ALTER TABLE ONLY "aca_magnet_internal"."threads"
    ADD CONSTRAINT "threads_initial_queue_id_key" UNIQUE ("initial_queue_id");

ALTER TABLE ONLY "aca_magnet_internal"."threads"
    ADD CONSTRAINT "threads_organization_id_sender_id_chat_id_key" UNIQUE ("organization_id", "sender_id", "chat_id");

ALTER TABLE ONLY "aca_magnet_internal"."threads"
    ADD CONSTRAINT "threads_pkey" PRIMARY KEY ("lead_id");

ALTER TABLE ONLY "public"."aca_activation_events"
    ADD CONSTRAINT "aca_activation_events_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."ad_accounts"
    ADD CONSTRAINT "ad_accounts_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."ad_connections"
    ADD CONSTRAINT "ad_connections_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."ad_metrics_daily"
    ADD CONSTRAINT "ad_metrics_daily_pkey" PRIMARY KEY ("ad_id", "date");

ALTER TABLE ONLY "public"."ads"
    ADD CONSTRAINT "ads_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."agent_runners"
    ADD CONSTRAINT "agent_runners_pkey" PRIMARY KEY ("organization_id", "label", "kinds_key");

ALTER TABLE ONLY "public"."agent_tasks"
    ADD CONSTRAINT "agent_tasks_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."ai_agents"
    ADD CONSTRAINT "ai_agents_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."calendar_youtube_media_limits"
    ADD CONSTRAINT "calendar_youtube_media_limits_pkey" PRIMARY KEY ("organization_id");

ALTER TABLE ONLY "public"."calendar_youtube_media"
    ADD CONSTRAINT "calendar_youtube_media_object_key_key" UNIQUE ("object_key");

ALTER TABLE ONLY "public"."calendar_youtube_media"
    ADD CONSTRAINT "calendar_youtube_media_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."campaign_trigger_apify_sources"
    ADD CONSTRAINT "campaign_trigger_apify_sources_pkey" PRIMARY KEY ("organization_id", "source_key");

ALTER TABLE ONLY "public"."company_investor_lookups"
    ADD CONSTRAINT "company_investor_lookups_pkey" PRIMARY KEY ("company_domain");

ALTER TABLE ONLY "public"."company_investors"
    ADD CONSTRAINT "company_investors_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."competitor_ads"
    ADD CONSTRAINT "competitor_ads_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."contact_fit_checks"
    ADD CONSTRAINT "contact_fit_checks_pkey" PRIMARY KEY ("contact_id", "criteria_key");

ALTER TABLE ONLY "public"."creative_angles"
    ADD CONSTRAINT "creative_angles_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."creative_assets"
    ADD CONSTRAINT "creative_assets_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."creative_briefs"
    ADD CONSTRAINT "creative_briefs_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."creative_concepts"
    ADD CONSTRAINT "creative_concepts_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."creative_counters"
    ADD CONSTRAINT "creative_counters_pkey" PRIMARY KEY ("organization_id", "scope");

ALTER TABLE ONLY "public"."creative_formats"
    ADD CONSTRAINT "creative_formats_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."creative_hooks"
    ADD CONSTRAINT "creative_hooks_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."creative_scrapes"
    ADD CONSTRAINT "creative_scrapes_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."creative_settings"
    ADD CONSTRAINT "creative_settings_pkey" PRIMARY KEY ("organization_id");

ALTER TABLE ONLY "public"."creative_tests"
    ADD CONSTRAINT "creative_tests_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."crm_contact_phone_candidates"
    ADD CONSTRAINT "crm_contact_phone_candidates_contact_id_phone_e164_key" UNIQUE ("contact_id", "phone_e164");

ALTER TABLE ONLY "public"."crm_contact_phone_candidates"
    ADD CONSTRAINT "crm_contact_phone_candidates_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."customer_reviews"
    ADD CONSTRAINT "customer_reviews_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."cyber_lead_scan_queue"
    ADD CONSTRAINT "cyber_lead_scan_queue_pkey" PRIMARY KEY ("contact_id");

ALTER TABLE ONLY "public"."direct_meta_post_preparations"
    ADD CONSTRAINT "direct_meta_post_preparations_pkey" PRIMARY KEY ("queue_id", "account_id", "content_hash");

ALTER TABLE ONLY "public"."direct_publishing_accounts"
    ADD CONSTRAINT "direct_publishing_accounts_organization_id_provider_remote__key" UNIQUE ("organization_id", "provider", "remote_id");

ALTER TABLE ONLY "public"."direct_publishing_accounts"
    ADD CONSTRAINT "direct_publishing_accounts_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."direct_publishing_attempts"
    ADD CONSTRAINT "direct_publishing_attempts_pkey" PRIMARY KEY ("queue_id");

ALTER TABLE ONLY "public"."direct_publishing_oauth_states"
    ADD CONSTRAINT "direct_publishing_oauth_states_completion_hash_key" UNIQUE ("completion_hash");

ALTER TABLE ONLY "public"."direct_publishing_oauth_states"
    ADD CONSTRAINT "direct_publishing_oauth_states_pkey" PRIMARY KEY ("state_hash");

ALTER TABLE ONLY "public"."direct_youtube_first_comments"
    ADD CONSTRAINT "direct_youtube_first_comments_pkey" PRIMARY KEY ("queue_id");

ALTER TABLE ONLY "public"."direct_youtube_transfers"
    ADD CONSTRAINT "direct_youtube_transfers_pkey" PRIMARY KEY ("queue_id");

ALTER TABLE "public"."email_domain_probes"
    ADD CONSTRAINT "email_domain_probes_outcome_check" CHECK (("outcome" = ANY (ARRAY['pending'::"text", 'delivered'::"text", 'smtp_accepted'::"text", 'failed_550'::"text", 'spam'::"text", 'send_failed'::"text", 'no_trace'::"text"]))) NOT VALID;

ALTER TABLE ONLY "public"."gtm_campaign_plans"
    ADD CONSTRAINT "gtm_campaign_plans_organization_id_plan_key_key" UNIQUE ("organization_id", "plan_key");

ALTER TABLE ONLY "public"."gtm_campaign_plans"
    ADD CONSTRAINT "gtm_campaign_plans_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."import_queue_settings"
    ADD CONSTRAINT "import_queue_settings_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."linkedin_creative_findings"
    ADD CONSTRAINT "linkedin_creative_findings_organization_id_source_key_key" UNIQUE ("organization_id", "source_key");

ALTER TABLE ONLY "public"."linkedin_creative_findings"
    ADD CONSTRAINT "linkedin_creative_findings_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."linkedin_creative_scan_settings"
    ADD CONSTRAINT "linkedin_creative_scan_settings_pkey" PRIMARY KEY ("organization_id");

ALTER TABLE ONLY "public"."linkedin_lead_magnet_public_backfill"
    ADD CONSTRAINT "linkedin_lead_magnet_public_b_sender_account_id_post_id_com_key" UNIQUE ("sender_account_id", "post_id", "comment_id");

ALTER TABLE ONLY "public"."linkedin_lead_magnet_public_backfill"
    ADD CONSTRAINT "linkedin_lead_magnet_public_backfill_pkey" PRIMARY KEY ("lead_id");

ALTER TABLE ONLY "public"."linkedin_received_requests"
    ADD CONSTRAINT "linkedin_received_requests_account_id_request_id_key" UNIQUE ("account_id", "request_id");

ALTER TABLE ONLY "public"."linkedin_received_requests"
    ADD CONSTRAINT "linkedin_received_requests_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."list_column_runs"
    ADD CONSTRAINT "list_column_runs_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."list_columns"
    ADD CONSTRAINT "list_columns_list_id_key_key" UNIQUE ("list_id", "key");

ALTER TABLE ONLY "public"."list_columns"
    ADD CONSTRAINT "list_columns_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."list_rows"
    ADD CONSTRAINT "list_rows_list_dedupe_key" UNIQUE ("list_id", "dedupe_key");

ALTER TABLE ONLY "public"."list_rows"
    ADD CONSTRAINT "list_rows_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."messaging_registrations"
    ADD CONSTRAINT "messaging_registrations_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."meta_ads_oauth_states"
    ADD CONSTRAINT "meta_ads_oauth_states_pkey" PRIMARY KEY ("state");

ALTER TABLE ONLY "public"."meta_lead_import_receipts"
    ADD CONSTRAINT "meta_lead_import_receipts_pkey" PRIMARY KEY ("organization_id", "meta_lead_id");

ALTER TABLE ONLY "public"."meta_page_connections"
    ADD CONSTRAINT "meta_page_connections_pkey" PRIMARY KEY ("organization_id", "capability");

ALTER TABLE ONLY "public"."phishing_scan_state"
    ADD CONSTRAINT "phishing_scan_state_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."plusvibe_campaign_links"
    ADD CONSTRAINT "plusvibe_campaign_links_connection_id_external_campaign_id_key" UNIQUE ("connection_id", "external_campaign_id");

ALTER TABLE ONLY "public"."plusvibe_campaign_links"
    ADD CONSTRAINT "plusvibe_campaign_links_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."plusvibe_webhook_events"
    ADD CONSTRAINT "plusvibe_webhook_events_pkey" PRIMARY KEY ("event_id");

ALTER TABLE ONLY "public"."postshiba_connection_clusters"
    ADD CONSTRAINT "postshiba_connection_clusters_connection_id_cluster_id_key" UNIQUE ("connection_id", "cluster_id");

ALTER TABLE ONLY "public"."postshiba_connection_clusters"
    ADD CONSTRAINT "postshiba_connection_clusters_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."skool_claim_codes"
    ADD CONSTRAINT "skool_claim_codes_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."skool_members"
    ADD CONSTRAINT "skool_members_pkey" PRIMARY KEY ("email");

ALTER TABLE ONLY "public"."table_configuration_versions"
    ADD CONSTRAINT "table_configuration_versions_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."table_dedupe_rules"
    ADD CONSTRAINT "table_dedupe_rules_pkey" PRIMARY KEY ("list_id");

ALTER TABLE ONLY "public"."table_dependency_reruns"
    ADD CONSTRAINT "table_dependency_reruns_pkey" PRIMARY KEY ("column_id", "row_id");

ALTER TABLE ONLY "public"."table_http_attempts"
    ADD CONSTRAINT "table_http_attempts_pkey" PRIMARY KEY ("run_id", "row_id");

ALTER TABLE ONLY "public"."table_http_credentials"
    ADD CONSTRAINT "table_http_credentials_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."table_http_import_states"
    ADD CONSTRAINT "table_http_import_states_pkey" PRIMARY KEY ("job_id");

ALTER TABLE ONLY "public"."table_http_refresh_identities"
    ADD CONSTRAINT "table_http_refresh_identities_pkey" PRIMARY KEY ("list_id", "identity_field_hash", "identity_hash");

ALTER TABLE ONLY "public"."table_import_jobs"
    ADD CONSTRAINT "table_import_jobs_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."table_promote_jobs"
    ADD CONSTRAINT "table_promote_jobs_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."table_saved_views"
    ADD CONSTRAINT "table_saved_views_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."table_source_refreshes"
    ADD CONSTRAINT "table_source_refreshes_pkey" PRIMARY KEY ("list_id");

ALTER TABLE ONLY "public"."table_waterfall_presets"
    ADD CONSTRAINT "table_waterfall_presets_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."table_webhooks"
    ADD CONSTRAINT "table_webhooks_pkey" PRIMARY KEY ("list_id");

ALTER TABLE ONLY "public"."table_workflow_presets"
    ADD CONSTRAINT "table_workflow_presets_pkey" PRIMARY KEY ("id");

ALTER TABLE "public"."unipile_leads"
    ADD CONSTRAINT "unipile_leads_connection_source_check" CHECK (("connection_source" = ANY (ARRAY['webhook'::"text", 'poll'::"text", 'sync'::"text", 'auto_accept'::"text", 'comment_payload'::"text", 'v2_profile'::"text"]))) NOT VALID;

ALTER TABLE ONLY "public"."vc_firms"
    ADD CONSTRAINT "vc_firms_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."vc_people"
    ADD CONSTRAINT "vc_people_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."vc_portfolio_companies"
    ADD CONSTRAINT "vc_portfolio_companies_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."vc_referral_jobs"
    ADD CONSTRAINT "vc_referral_jobs_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."voc_snippets"
    ADD CONSTRAINT "voc_snippets_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."workflow_run_steps"
    ADD CONSTRAINT "workflow_run_steps_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."workflow_runs"
    ADD CONSTRAINT "workflow_runs_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."workflow_versions"
    ADD CONSTRAINT "workflow_versions_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."workflow_versions"
    ADD CONSTRAINT "workflow_versions_workflow_id_version_key" UNIQUE ("workflow_id", "version");

ALTER TABLE ONLY "public"."workflows"
    ADD CONSTRAINT "workflows_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."workspace_competitors"
    ADD CONSTRAINT "workspace_competitors_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."workspace_context_sections"
    ADD CONSTRAINT "workspace_context_sections_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."workspace_log"
    ADD CONSTRAINT "workspace_log_pkey" PRIMARY KEY ("id");

CREATE INDEX "aca_activation_events_org_created_idx" ON "public"."aca_activation_events" USING "btree" ("organization_id", "created_at" DESC);

CREATE INDEX "aca_activation_events_type_created_idx" ON "public"."aca_activation_events" USING "btree" ("event_type", "created_at" DESC);

CREATE UNIQUE INDEX "ad_accounts_org_ext_uniq" ON "public"."ad_accounts" USING "btree" ("organization_id", "platform", "external_id");

CREATE UNIQUE INDEX "ad_connections_org_platform_uniq" ON "public"."ad_connections" USING "btree" ("organization_id", "platform");

CREATE INDEX "ad_metrics_daily_org_date_idx" ON "public"."ad_metrics_daily" USING "btree" ("organization_id", "date");

CREATE INDEX "ads_account_idx" ON "public"."ads" USING "btree" ("ad_account_id");

CREATE UNIQUE INDEX "ads_org_ext_uniq" ON "public"."ads" USING "btree" ("organization_id", "platform", "external_ad_id");

CREATE INDEX "agent_runners_org_seen_idx" ON "public"."agent_runners" USING "btree" ("organization_id", "last_seen_at" DESC);

CREATE INDEX "agent_tasks_claimed_expiry_idx" ON "public"."agent_tasks" USING "btree" ("claim_expires_at") WHERE ("status" = 'claimed'::"text");

CREATE INDEX "agent_tasks_gemini_personal_open_idx" ON "public"."agent_tasks" USING "btree" ("organization_id", "subscription_owner_id", "due_at", "priority" DESC, "created_at") WHERE (("status" = 'open'::"text") AND ("subscription_owner_id" IS NOT NULL) AND ("kind" = ANY (ARRAY['research_rows'::"text", 'draft_agent'::"text"])));

CREATE UNIQUE INDEX "agent_tasks_live_subject_uniq" ON "public"."agent_tasks" USING "btree" ("organization_id", "kind", "subject_type", "subject_id") WHERE ("status" = ANY (ARRAY['open'::"text", 'claimed'::"text"]));

CREATE INDEX "agent_tasks_org_claimed_at_idx" ON "public"."agent_tasks" USING "btree" ("organization_id", "claimed_at" DESC) WHERE ("claimed_at" IS NOT NULL);

CREATE INDEX "agent_tasks_org_status_due_idx" ON "public"."agent_tasks" USING "btree" ("organization_id", "status", "due_at");

CREATE INDEX "agent_tasks_research_run_idx" ON "public"."agent_tasks" USING "btree" ((("payload" ->> 'run_id'::"text"))) WHERE ("kind" = 'research_rows'::"text");

CREATE INDEX "ai_agents_org_idx" ON "public"."ai_agents" USING "btree" ("organization_id", "updated_at" DESC) WHERE ("archived_at" IS NULL);

CREATE INDEX "calendar_youtube_media_expiration" ON "public"."calendar_youtube_media" USING "btree" ("expires_at") WHERE (NOT "keep");

CREATE INDEX "calendar_youtube_media_org" ON "public"."calendar_youtube_media" USING "btree" ("organization_id");

CREATE INDEX "campaign_trigger_apify_sources_in_flight" ON "public"."campaign_trigger_apify_sources" USING "btree" ("run_started_at") WHERE ("run_id" IS NOT NULL);

CREATE UNIQUE INDEX "company_investors_domain_firm_uniq" ON "public"."company_investors" USING "btree" ("company_domain", "firm_id");

CREATE INDEX "competitor_ads_competitor_idx" ON "public"."competitor_ads" USING "btree" ("competitor_id");

CREATE INDEX "competitor_ads_meta_discover_idx" ON "public"."competitor_ads" USING "btree" ("organization_id", "started_at" DESC NULLS LAST, "id") WHERE ("meta_archive_seen_at" IS NOT NULL);

CREATE UNIQUE INDEX "competitor_ads_org_archive_uniq" ON "public"."competitor_ads" USING "btree" ("organization_id", "ad_archive_id");

CREATE INDEX "contact_fit_checks_org_key_idx" ON "public"."contact_fit_checks" USING "btree" ("organization_id", "criteria_key", "verdict");

CREATE INDEX "content_ideas_creative_brief_idx" ON "public"."content_ideas" USING "btree" ("creative_brief_id") WHERE ("creative_brief_id" IS NOT NULL);

CREATE INDEX "content_ideas_creative_concept_idx" ON "public"."content_ideas" USING "btree" ("creative_concept_id") WHERE ("creative_concept_id" IS NOT NULL);

CREATE UNIQUE INDEX "creative_angles_org_code_uniq" ON "public"."creative_angles" USING "btree" ("organization_id", "code");

CREATE INDEX "creative_angles_org_status_idx" ON "public"."creative_angles" USING "btree" ("organization_id", "status", "updated_at" DESC);

CREATE UNIQUE INDEX "creative_assets_ad_uniq" ON "public"."creative_assets" USING "btree" ("organization_id", "external_ad_id") WHERE ("external_ad_id" IS NOT NULL);

CREATE INDEX "creative_assets_brief_idx" ON "public"."creative_assets" USING "btree" ("brief_id");

CREATE UNIQUE INDEX "creative_assets_queue_uniq" ON "public"."creative_assets" USING "btree" ("publish_queue_id") WHERE ("publish_queue_id" IS NOT NULL);

CREATE INDEX "creative_briefs_angle_idx" ON "public"."creative_briefs" USING "btree" ("angle_id");

CREATE INDEX "creative_briefs_concept_idx" ON "public"."creative_briefs" USING "btree" ("concept_id") WHERE ("concept_id" IS NOT NULL);

CREATE UNIQUE INDEX "creative_briefs_org_code_uniq" ON "public"."creative_briefs" USING "btree" ("organization_id", "code");

CREATE INDEX "creative_briefs_org_status_idx" ON "public"."creative_briefs" USING "btree" ("organization_id", "status", "updated_at" DESC);

CREATE INDEX "creative_briefs_test_idx" ON "public"."creative_briefs" USING "btree" ("test_id") WHERE ("test_id" IS NOT NULL);

CREATE INDEX "creative_concepts_angle_idx" ON "public"."creative_concepts" USING "btree" ("angle_id");

CREATE INDEX "creative_concepts_format_idx" ON "public"."creative_concepts" USING "btree" ("format_id") WHERE ("format_id" IS NOT NULL);

CREATE UNIQUE INDEX "creative_concepts_org_code_uniq" ON "public"."creative_concepts" USING "btree" ("organization_id", "code");

CREATE INDEX "creative_concepts_org_status_idx" ON "public"."creative_concepts" USING "btree" ("organization_id", "status", "created_at" DESC);

CREATE INDEX "creative_concepts_post_group_idx" ON "public"."creative_concepts" USING "btree" ("post_group_id") WHERE ("post_group_id" IS NOT NULL);

CREATE UNIQUE INDEX "creative_formats_org_code_uniq" ON "public"."creative_formats" USING "btree" ("organization_id", "code");

CREATE INDEX "creative_formats_org_status_idx" ON "public"."creative_formats" USING "btree" ("organization_id", "status");

CREATE INDEX "creative_hooks_angle_idx" ON "public"."creative_hooks" USING "btree" ("angle_id");

CREATE UNIQUE INDEX "creative_hooks_org_code_uniq" ON "public"."creative_hooks" USING "btree" ("organization_id", "code");

CREATE INDEX "creative_scrapes_org_idx" ON "public"."creative_scrapes" USING "btree" ("organization_id", "created_at" DESC);

CREATE INDEX "creative_scrapes_running_idx" ON "public"."creative_scrapes" USING "btree" ("status") WHERE ("status" = 'running'::"text");

CREATE UNIQUE INDEX "creative_tests_org_code_uniq" ON "public"."creative_tests" USING "btree" ("organization_id", "code");

CREATE INDEX "crm_contact_phone_candidates_org_phone_idx" ON "public"."crm_contact_phone_candidates" USING "btree" ("organization_id", "phone_e164");

CREATE UNIQUE INDEX "crm_conversations_contact_email_no_mailbox_provider_uidx" ON "public"."crm_conversations" USING "btree" ("contact_id", "channel", "provider") WHERE (("channel" = 'email'::"text") AND ("mailbox_id" IS NULL));

CREATE UNIQUE INDEX "customer_reviews_org_ext_uniq" ON "public"."customer_reviews" USING "btree" ("organization_id", "platform", "external_id");

CREATE INDEX "customer_reviews_unmined_idx" ON "public"."customer_reviews" USING "btree" ("organization_id", "created_at") WHERE ("mined_at" IS NULL);

CREATE INDEX "direct_publishing_oauth_states_workspace_expiry_idx" ON "public"."direct_publishing_oauth_states" USING "btree" ("organization_id", "expires_at");

CREATE INDEX "direct_youtube_first_comments_due" ON "public"."direct_youtube_first_comments" USING "btree" ("due_at") WHERE ("state" = ANY (ARRAY['queued'::"text", 'sending'::"text"]));

CREATE INDEX "email_sequence_enrollments_paused_by_conversation_id_idx" ON "public"."email_sequence_enrollments" USING "btree" ("paused_by_conversation_id") WHERE ("paused_by_conversation_id" IS NOT NULL);

CREATE UNIQUE INDEX "email_tool_connections_org_tool_workspace_key" ON "public"."email_tool_connections" USING "btree" ("organization_id", "tool_type", "external_workspace_id") WHERE ("external_workspace_id" IS NOT NULL);

CREATE UNIQUE INDEX "email_tool_connections_webhook_token_key" ON "public"."email_tool_connections" USING "btree" ("webhook_token") WHERE ("webhook_token" IS NOT NULL);

CREATE INDEX "idx_crm_contacts_org_country_lower" ON "public"."crm_contacts" USING "btree" ("organization_id", "lower"("country")) WHERE ("country" IS NOT NULL);

CREATE INDEX "idx_crm_contacts_org_is_b2b_lower" ON "public"."crm_contacts" USING "btree" ("organization_id", "lower"(("enrichment_data" ->> 'is_b2b'::"text"))) WHERE (("enrichment_data" ->> 'is_b2b'::"text") IS NOT NULL);

CREATE INDEX "idx_crm_message_queue_pending_conversation" ON "public"."crm_message_queue" USING "btree" ("conversation_id", "scheduled_for") WHERE ("status" = 'pending'::"text");

CREATE INDEX "idx_crm_message_queue_pending_reply_cancel" ON "public"."crm_message_queue" USING "btree" ("contact_id") WHERE (("status" = ANY (ARRAY['pending'::"text", 'rate_limited'::"text"])) AND "cancel_on_reply");

CREATE INDEX "idx_crm_messages_reply_to_message_id" ON "public"."crm_messages" USING "btree" ("reply_to_message_id") WHERE ("reply_to_message_id" IS NOT NULL);

CREATE INDEX "idx_csv_import_jobs_pending_created" ON "public"."csv_import_jobs" USING "btree" ("created_at") WHERE ("status" = 'pending'::"text");

CREATE INDEX "idx_csv_import_jobs_running_org" ON "public"."csv_import_jobs" USING "btree" ("organization_id") WHERE ("status" = 'running'::"text");

CREATE INDEX "idx_cyber_lead_scan_queue_due" ON "public"."cyber_lead_scan_queue" USING "btree" ("next_attempt_at") WHERE ("done_at" IS NULL);

CREATE INDEX "idx_email_enrollment_jobs_queued" ON "public"."email_enrollment_jobs" USING "btree" ("sequence_id", "created_at") WHERE ("status" = 'queued'::"text");

CREATE INDEX "idx_linkedin_received_requests_org" ON "public"."linkedin_received_requests" USING "btree" ("organization_id", "seen_at" DESC);

CREATE INDEX "idx_list_column_runs_active" ON "public"."list_column_runs" USING "btree" ("status", "locked_until") WHERE ("status" = ANY (ARRAY['queued'::"text", 'running'::"text"]));

CREATE INDEX "idx_list_column_runs_list" ON "public"."list_column_runs" USING "btree" ("list_id", "created_at" DESC);

CREATE INDEX "idx_list_columns_auto_run" ON "public"."list_columns" USING "btree" ("list_id") WHERE (("config" ->> 'auto_run'::"text") = 'true'::"text");

CREATE INDEX "idx_list_columns_list" ON "public"."list_columns" USING "btree" ("list_id", "position");

CREATE INDEX "idx_list_columns_scheduled_ai" ON "public"."list_columns" USING "btree" ((("config" ->> 'schedule'::"text"))) WHERE ("type" = 'ai'::"text");

CREATE INDEX "idx_list_columns_scheduled_signal" ON "public"."list_columns" USING "btree" ((("config" ->> 'schedule'::"text"))) WHERE ("type" = 'signal'::"text");

CREATE INDEX "idx_list_rows_contact" ON "public"."list_rows" USING "btree" ("contact_id") WHERE ("contact_id" IS NOT NULL);

CREATE INDEX "idx_list_rows_data_lookup" ON "public"."list_rows" USING "gin" ("data" "jsonb_path_ops");

CREATE INDEX "idx_list_rows_list_id" ON "public"."list_rows" USING "btree" ("list_id", "id");

CREATE INDEX "idx_llpi_claim_line" ON "public"."lead_list_processing_items" USING "btree" ("lead_list_id", "stage", "next_attempt_at", "created_at") WHERE ("status" = ANY (ARRAY['pending'::"text", 'retry'::"text"]));

CREATE INDEX "idx_llpi_claim_line_manual" ON "public"."lead_list_processing_items" USING "btree" ("lead_list_id", "stage", "next_attempt_at", "created_at") WHERE (("status" = ANY (ARRAY['pending'::"text", 'retry'::"text"])) AND "manual_run");

CREATE INDEX "idx_messaging_registrations_due" ON "public"."messaging_registrations" USING "btree" ("next_check_at") WHERE ("status" = ANY (ARRAY['submitting'::"text", 'in_review'::"text"]));

CREATE INDEX "idx_messaging_registrations_org" ON "public"."messaging_registrations" USING "btree" ("organization_id", "created_at" DESC);

CREATE INDEX "idx_postshiba_connection_clusters_cluster" ON "public"."postshiba_connection_clusters" USING "btree" ("cluster_id");

CREATE INDEX "idx_public_signals_domain_date" ON "public"."public_signals" USING "btree" ("domain", "signal_date" DESC) WHERE "published";

CREATE INDEX "idx_table_import_jobs_active" ON "public"."table_import_jobs" USING "btree" ("status", "locked_until") WHERE ("status" = ANY (ARRAY['queued'::"text", 'running'::"text"]));

CREATE INDEX "idx_table_import_jobs_list" ON "public"."table_import_jobs" USING "btree" ("list_id", "created_at" DESC);

CREATE INDEX "idx_unipile_campaigns_workflow" ON "public"."unipile_campaigns" USING "btree" ("workflow_id") WHERE ("workflow_id" IS NOT NULL);

CREATE INDEX "linkedin_creative_findings_recent" ON "public"."linkedin_creative_findings" USING "btree" ("organization_id", "detected_at" DESC);

CREATE UNIQUE INDEX "list_column_runs_active_http_column" ON "public"."list_column_runs" USING "btree" ("column_id") WHERE (("http_config" IS NOT NULL) AND ("status" = ANY (ARRAY['queued'::"text", 'running'::"text"])));

CREATE INDEX "list_column_runs_by_column_and_date" ON "public"."list_column_runs" USING "btree" ("column_id", "created_at" DESC);

CREATE INDEX "list_columns_scheduled_lookup" ON "public"."list_columns" USING "btree" ((("config" ->> 'schedule'::"text"))) WHERE (("config" ->> 'schedule'::"text") = ANY (ARRAY['hourly'::"text", 'daily'::"text", 'weekly'::"text", 'biweekly'::"text", 'monthly'::"text", 'quarterly'::"text"]));

CREATE INDEX "list_rows_contact_idx" ON "public"."list_rows" USING "btree" ("list_id", "contact_id") WHERE ("contact_id" IS NOT NULL);

CREATE INDEX "list_rows_unlinked_idx" ON "public"."list_rows" USING "btree" ("list_id", "id") WHERE ("contact_id" IS NULL);

CREATE INDEX "meta_ads_oauth_states_expiry_idx" ON "public"."meta_ads_oauth_states" USING "btree" ("expires_at");

CREATE INDEX "meta_lead_import_receipts_contact_idx" ON "public"."meta_lead_import_receipts" USING "btree" ("contact_id");

CREATE INDEX "plusvibe_campaign_links_org_idx" ON "public"."plusvibe_campaign_links" USING "btree" ("organization_id");

CREATE INDEX "plusvibe_campaign_links_sequence_idx" ON "public"."plusvibe_campaign_links" USING "btree" ("sequence_id");

CREATE INDEX "plusvibe_webhook_events_conn_received_idx" ON "public"."plusvibe_webhook_events" USING "btree" ("connection_id", "received_at" DESC);

CREATE INDEX "plusvibe_webhook_events_pending_idx" ON "public"."plusvibe_webhook_events" USING "btree" ("received_at") WHERE ("status" = ANY (ARRAY['received'::"text", 'failed'::"text"]));

CREATE UNIQUE INDEX "public_signal_eligible_people_cache_pk" ON "public"."public_signal_eligible_people_cache" USING "btree" ("company_key", "person_id");

CREATE INDEX "publish_queue_active_youtube_media" ON "public"."publish_queue" USING "btree" ("organization_id", (("publish_content" ->> 'videoUrl'::"text"))) WHERE (("status" = ANY (ARRAY['open'::"text", 'draft'::"text", 'pending'::"text", 'publishing'::"text", 'failed'::"text"])) AND (("publish_content" ->> 'videoUrl'::"text") ~~ 'youtube-media:%'::"text"));

CREATE INDEX "publish_queue_open_slots_idx" ON "public"."publish_queue" USING "btree" ("autopilot_id", "scheduled_for") WHERE ("status" = 'open'::"text");

CREATE INDEX "publish_queue_youtube_media_due_idx" ON "public"."publish_queue" USING "btree" ("scheduled_for") WHERE (("status" = ANY (ARRAY['pending'::"text", 'publishing'::"text"])) AND ("lower"("platform") = 'youtube'::"text") AND ("account_id" ~~ 'direct:%'::"text") AND (("publish_content" ->> 'videoUrl'::"text") ~~ 'youtube-media:%'::"text"));

CREATE INDEX "skool_claim_codes_lookup_idx" ON "public"."skool_claim_codes" USING "btree" ("organization_id", "email", "created_at" DESC);

CREATE INDEX "skool_members_claimed_org_idx" ON "public"."skool_members" USING "btree" ("claimed_organization_id") WHERE ("claimed_organization_id" IS NOT NULL);

CREATE INDEX "table_configuration_versions_by_list" ON "public"."table_configuration_versions" USING "btree" ("organization_id", "list_id", "created_at" DESC);

CREATE INDEX "table_dependency_reruns_pending" ON "public"."table_dependency_reruns" USING "btree" ("column_id", "row_id") WHERE ("run_id" IS NULL);

CREATE INDEX "table_dependency_reruns_run" ON "public"."table_dependency_reruns" USING "btree" ("run_id") WHERE ("run_id" IS NOT NULL);

CREATE INDEX "table_http_attempts_in_flight" ON "public"."table_http_attempts" USING "btree" ("column_id", "row_id", "started_at") WHERE ("result" IS NULL);

CREATE INDEX "table_http_credentials_workspace" ON "public"."table_http_credentials" USING "btree" ("organization_id", "name");

CREATE INDEX "table_http_refresh_identities_row" ON "public"."table_http_refresh_identities" USING "btree" ("row_id");

CREATE INDEX "table_promote_jobs_active_idx" ON "public"."table_promote_jobs" USING "btree" ("created_at") WHERE ("status" = ANY (ARRAY['queued'::"text", 'running'::"text"]));

CREATE INDEX "table_promote_jobs_list_idx" ON "public"."table_promote_jobs" USING "btree" ("list_id", "created_at" DESC);

CREATE UNIQUE INDEX "table_saved_views_name" ON "public"."table_saved_views" USING "btree" ("list_id", "lower"("btrim"("name")));

CREATE INDEX "table_source_refreshes_due" ON "public"."table_source_refreshes" USING "btree" ("next_refresh_at") WHERE ("next_refresh_at" IS NOT NULL);

CREATE UNIQUE INDEX "table_waterfall_presets_workspace_name" ON "public"."table_waterfall_presets" USING "btree" ("organization_id", "kind", "lower"("btrim"("name")));

CREATE UNIQUE INDEX "table_workflow_presets_workspace_name" ON "public"."table_workflow_presets" USING "btree" ("organization_id", "kind", "lower"("btrim"("name")));

CREATE INDEX "unipile_monitored_posts_post_id_active_idx" ON "public"."unipile_monitored_posts" USING "btree" ("post_id") WHERE "is_active";

CREATE INDEX "vc_firms_domain_idx" ON "public"."vc_firms" USING "btree" ("domain") WHERE ("domain" IS NOT NULL);

CREATE UNIQUE INDEX "vc_firms_name_key_uniq" ON "public"."vc_firms" USING "btree" ("name_key");

CREATE UNIQUE INDEX "vc_people_firm_name_uniq" ON "public"."vc_people" USING "btree" ("firm_id", "lower"("name"));

CREATE INDEX "vc_portfolio_domain_idx" ON "public"."vc_portfolio_companies" USING "btree" ("domain") WHERE ("domain" IS NOT NULL);

CREATE UNIQUE INDEX "vc_portfolio_firm_company_uniq" ON "public"."vc_portfolio_companies" USING "btree" ("firm_id", "lower"("company_name"));

CREATE INDEX "vc_referral_jobs_active_idx" ON "public"."vc_referral_jobs" USING "btree" ("status", "locked_until") WHERE ("status" = ANY (ARRAY['queued'::"text", 'running'::"text"]));

CREATE INDEX "vc_referral_jobs_list_idx" ON "public"."vc_referral_jobs" USING "btree" ("source_list_id", "created_at" DESC);

CREATE INDEX "voc_snippets_org_kind_idx" ON "public"."voc_snippets" USING "btree" ("organization_id", "kind", "created_at" DESC);

CREATE UNIQUE INDEX "voc_snippets_org_quote_uniq" ON "public"."voc_snippets" USING "btree" ("organization_id", "md5"("lower"("quote")));

CREATE INDEX "workflow_run_steps_run_idx" ON "public"."workflow_run_steps" USING "btree" ("run_id", "id");

CREATE INDEX "workflow_runs_claim_idx" ON "public"."workflow_runs" USING "btree" ("created_at") WHERE ("status" = ANY (ARRAY['queued'::"text", 'running'::"text", 'waiting'::"text"]));

CREATE UNIQUE INDEX "workflow_runs_outreach_cell_once" ON "public"."workflow_runs" USING "btree" ((("input" ->> 'outreach_column_id'::"text")), (("input" ->> 'row_id'::"text"))) WHERE (("trigger_type" = 'table_row'::"text") AND ("input" ? 'outreach_column_id'::"text"));

CREATE UNIQUE INDEX "workflow_runs_outreach_contact_once" ON "public"."workflow_runs" USING "btree" ((("input" ->> 'outreach_column_id'::"text")), (("input" ->> 'contact_id'::"text"))) WHERE (("trigger_type" = 'table_row'::"text") AND ("input" ? 'outreach_column_id'::"text") AND ("input" ? 'contact_id'::"text"));

CREATE INDEX "workflow_runs_wf_idx" ON "public"."workflow_runs" USING "btree" ("workflow_id", "created_at" DESC);

CREATE INDEX "workflows_live_list_idx" ON "public"."workflows" USING "btree" ("trigger_list_id") WHERE (("status" = 'live'::"text") AND ("archived_at" IS NULL));

CREATE INDEX "workflows_live_signal_idx" ON "public"."workflows" USING "btree" ("organization_id") WHERE (("status" = 'live'::"text") AND ("archived_at" IS NULL) AND ("trigger_type" = 'signal'::"text"));

CREATE INDEX "workflows_org_idx" ON "public"."workflows" USING "btree" ("organization_id", "updated_at" DESC) WHERE ("archived_at" IS NULL);

CREATE UNIQUE INDEX "workflows_webhook_token_idx" ON "public"."workflows" USING "btree" ("webhook_token");

CREATE UNIQUE INDEX "workspace_competitors_org_domain_idx" ON "public"."workspace_competitors" USING "btree" ("organization_id", "lower"("domain"));

CREATE UNIQUE INDEX "workspace_context_sections_org_slug_idx" ON "public"."workspace_context_sections" USING "btree" ("organization_id", "slug");

CREATE INDEX "workspace_log_org_created_idx" ON "public"."workspace_log" USING "btree" ("organization_id", "created_at" DESC);

CREATE INDEX "workspace_log_org_kind_created_idx" ON "public"."workspace_log" USING "btree" ("organization_id", "kind", "created_at" DESC);

CREATE STATISTICS "public"."crm_contacts_stx_country" ON "organization_id", "lower"("country") FROM "public"."crm_contacts";

ALTER STATISTICS "public"."crm_contacts_stx_country" OWNER TO "postgres";

CREATE STATISTICS "public"."crm_contacts_stx_department" ON "organization_id", "lower"("enrichment_data" ->> 'department'::"text") FROM "public"."crm_contacts";

ALTER STATISTICS "public"."crm_contacts_stx_department" OWNER TO "postgres";

CREATE STATISTICS "public"."crm_contacts_stx_hiring" ON "organization_id", "lower"("enrichment_data" ->> 'hiring_sales_roles'::"text") FROM "public"."crm_contacts";

ALTER STATISTICS "public"."crm_contacts_stx_hiring" OWNER TO "postgres";

CREATE STATISTICS "public"."crm_contacts_stx_industry" ON "organization_id", "lower"(("enrichment_data" -> 'company'::"text") ->> 'industry'::"text") FROM "public"."crm_contacts";

ALTER STATISTICS "public"."crm_contacts_stx_industry" OWNER TO "postgres";

CREATE STATISTICS "public"."crm_contacts_stx_is_b2b" ON "organization_id", "lower"("enrichment_data" ->> 'is_b2b'::"text") FROM "public"."crm_contacts";

ALTER STATISTICS "public"."crm_contacts_stx_is_b2b" OWNER TO "postgres";

CREATE STATISTICS "public"."crm_contacts_stx_outbound" ON "organization_id", "lower"("enrichment_data" ->> 'has_outbound_motion'::"text") FROM "public"."crm_contacts";

ALTER STATISTICS "public"."crm_contacts_stx_outbound" OWNER TO "postgres";

CREATE STATISTICS "public"."crm_contacts_stx_revenue_model" ON "organization_id", "lower"("enrichment_data" ->> 'revenue_model'::"text") FROM "public"."crm_contacts";

ALTER STATISTICS "public"."crm_contacts_stx_revenue_model" OWNER TO "postgres";

CREATE STATISTICS "public"."crm_contacts_stx_seniority" ON "organization_id", "lower"("enrichment_data" ->> 'seniority'::"text") FROM "public"."crm_contacts";

ALTER STATISTICS "public"."crm_contacts_stx_seniority" OWNER TO "postgres";

CREATE OR REPLACE TRIGGER "a_keep_manual_reply_intent" BEFORE UPDATE OF "lead_intent", "lead_intent_manually_set_at" ON "public"."crm_conversations" FOR EACH ROW EXECUTE FUNCTION "public"."keep_manual_reply_intent"();

CREATE OR REPLACE TRIGGER "aca_magnet_manage_thread" BEFORE INSERT OR UPDATE OF "ai_enabled", "channel_account_id", "external_conversation_id" ON "public"."crm_conversations" FOR EACH ROW EXECUTE FUNCTION "aca_magnet_internal"."manage_thread"();

CREATE OR REPLACE TRIGGER "aca_magnet_record_delivery" AFTER UPDATE OF "status" ON "public"."unipile_message_queue" FOR EACH ROW WHEN ((("new"."status" = 'sent'::"text") AND ("old"."status" IS DISTINCT FROM "new"."status"))) EXECUTE FUNCTION "aca_magnet_internal"."record_delivery"();

CREATE OR REPLACE TRIGGER "ad_accounts_touch" BEFORE UPDATE ON "public"."ad_accounts" FOR EACH ROW EXECUTE FUNCTION "public"."creative_touch_updated_at"();

CREATE OR REPLACE TRIGGER "ad_connections_touch" BEFORE UPDATE ON "public"."ad_connections" FOR EACH ROW EXECUTE FUNCTION "public"."creative_touch_updated_at"();

CREATE OR REPLACE TRIGGER "ads_touch" BEFORE UPDATE ON "public"."ads" FOR EACH ROW EXECUTE FUNCTION "public"."creative_touch_updated_at"();

CREATE OR REPLACE TRIGGER "ai_agents_bump_version" BEFORE UPDATE ON "public"."ai_agents" FOR EACH ROW EXECUTE FUNCTION "public"."ai_agents_bump_version"();

CREATE OR REPLACE TRIGGER "api_access_keys_guard_identity" BEFORE UPDATE ON "public"."api_access_keys" FOR EACH ROW EXECUTE FUNCTION "public"."api_access_keys_guard_identity"();

CREATE OR REPLACE TRIGGER "check_calendar_youtube_media_reference" BEFORE INSERT OR UPDATE OF "publish_content", "status", "organization_id", "platform", "account_id" ON "public"."publish_queue" FOR EACH ROW EXECUTE FUNCTION "public"."check_calendar_youtube_media_reference"();

CREATE OR REPLACE TRIGGER "collect_table_insert_dependencies" AFTER INSERT ON "public"."list_rows" REFERENCING NEW TABLE AS "dependency_new_rows" FOR EACH STATEMENT EXECUTE FUNCTION "public"."collect_table_dependency_reruns"();

CREATE OR REPLACE TRIGGER "collect_table_update_dependencies" AFTER UPDATE ON "public"."list_rows" REFERENCING OLD TABLE AS "dependency_old_rows" NEW TABLE AS "dependency_new_rows" FOR EACH STATEMENT EXECUTE FUNCTION "public"."collect_table_dependency_reruns"();

CREATE OR REPLACE TRIGGER "create_table_http_output_columns" AFTER INSERT OR UPDATE OF "config" ON "public"."list_columns" FOR EACH ROW EXECUTE FUNCTION "public"."create_table_http_output_columns"();

CREATE OR REPLACE TRIGGER "creative_angles_touch" BEFORE UPDATE ON "public"."creative_angles" FOR EACH ROW EXECUTE FUNCTION "public"."creative_touch_updated_at"();

CREATE OR REPLACE TRIGGER "creative_briefs_touch" BEFORE UPDATE ON "public"."creative_briefs" FOR EACH ROW EXECUTE FUNCTION "public"."creative_touch_updated_at"();

CREATE OR REPLACE TRIGGER "creative_concepts_touch" BEFORE UPDATE ON "public"."creative_concepts" FOR EACH ROW EXECUTE FUNCTION "public"."creative_touch_updated_at"();

CREATE OR REPLACE TRIGGER "creative_formats_touch" BEFORE UPDATE ON "public"."creative_formats" FOR EACH ROW EXECUTE FUNCTION "public"."creative_touch_updated_at"();

CREATE OR REPLACE TRIGGER "creative_tests_touch" BEFORE UPDATE ON "public"."creative_tests" FOR EACH ROW EXECUTE FUNCTION "public"."creative_touch_updated_at"();

CREATE OR REPLACE TRIGGER "email_enrollment_job_promote_next" AFTER UPDATE OF "status" ON "public"."email_enrollment_jobs" FOR EACH ROW WHEN ((("old"."status" = ANY (ARRAY['pending'::"text", 'snapshotting'::"text", 'running'::"text"])) AND ("new"."status" = ANY (ARRAY['completed'::"text", 'failed'::"text", 'cancelled'::"text"])))) EXECUTE FUNCTION "public"."trg_email_enrollment_job_promote_next"();

CREATE OR REPLACE TRIGGER "enqueue_direct_youtube_first_comment" BEFORE UPDATE OF "status" ON "public"."publish_queue" FOR EACH ROW EXECUTE FUNCTION "public"."enqueue_direct_youtube_first_comment"();

CREATE OR REPLACE TRIGGER "finish_table_dependency_reruns" AFTER UPDATE OF "status" ON "public"."list_column_runs" FOR EACH ROW WHEN ((("old"."status" IS DISTINCT FROM "new"."status") AND ("new"."status" = ANY (ARRAY['done'::"text", 'failed'::"text", 'cancelled'::"text"])))) EXECUTE FUNCTION "public"."finish_table_dependency_reruns"();

CREATE OR REPLACE TRIGGER "guard_table_rerun_dependencies" BEFORE INSERT OR UPDATE OF "config", "type", "key" ON "public"."list_columns" FOR EACH ROW EXECUTE FUNCTION "public"."guard_table_rerun_dependencies"();

CREATE OR REPLACE TRIGGER "lead_list_members_enqueue_workflows" AFTER INSERT ON "public"."lead_list_members" REFERENCING NEW TABLE AS "new_rows" FOR EACH STATEMENT EXECUTE FUNCTION "public"."enqueue_workflows_on_list_member"();

CREATE OR REPLACE TRIGGER "list_rows_count_del" AFTER DELETE ON "public"."list_rows" REFERENCING OLD TABLE AS "old_rows" FOR EACH STATEMENT EXECUTE FUNCTION "public"."list_rows_count_del"();

CREATE OR REPLACE TRIGGER "list_rows_count_ins" AFTER INSERT ON "public"."list_rows" REFERENCING NEW TABLE AS "new_rows" FOR EACH STATEMENT EXECUTE FUNCTION "public"."list_rows_count_ins"();

CREATE OR REPLACE TRIGGER "protect_direct_youtube_transfer" BEFORE DELETE OR UPDATE ON "public"."publish_queue" FOR EACH ROW EXECUTE FUNCTION "public"."protect_direct_youtube_transfer"();

CREATE OR REPLACE TRIGGER "protect_http_import_job_update" BEFORE UPDATE ON "public"."table_import_jobs" FOR EACH ROW EXECUTE FUNCTION "public"."protect_http_import_job_update"();

CREATE OR REPLACE TRIGGER "table_dedupe_value_before_write" BEFORE INSERT OR UPDATE OF "data", "list_id" ON "public"."list_rows" FOR EACH ROW EXECUTE FUNCTION "public"."guard_table_dedupe_value"();

CREATE OR REPLACE TRIGGER "trg_cancel_scheduled_replies_on_inbound" AFTER INSERT ON "public"."crm_messages" FOR EACH ROW WHEN (("new"."direction" = 'inbound'::"text")) EXECUTE FUNCTION "public"."cancel_scheduled_replies_on_inbound"();

CREATE OR REPLACE TRIGGER "trg_comment_watcher_follow" AFTER UPDATE OF "status", "archived_at", "name", "trigger_type", "live_version" ON "public"."workflows" FOR EACH ROW EXECUTE FUNCTION "public"."comment_watcher_follow_workflow"();

CREATE OR REPLACE TRIGGER "trg_comment_watcher_follow_del" BEFORE DELETE ON "public"."workflows" FOR EACH ROW EXECUTE FUNCTION "public"."comment_watcher_follow_workflow"();

CREATE OR REPLACE TRIGGER "trg_commenter_to_table_ins" AFTER INSERT ON "public"."unipile_leads" FOR EACH ROW EXECUTE FUNCTION "public"."commenter_to_table"();

CREATE OR REPLACE TRIGGER "trg_commenter_to_table_upd" AFTER UPDATE ON "public"."unipile_leads" FOR EACH ROW WHEN ((("old"."status" IS DISTINCT FROM "new"."status") OR ("old"."crm_contact_id" IS DISTINCT FROM "new"."crm_contact_id") OR ("old"."replied_at" IS DISTINCT FROM "new"."replied_at") OR ("old"."reply_text" IS DISTINCT FROM "new"."reply_text") OR ("old"."commenter_headline" IS DISTINCT FROM "new"."commenter_headline"))) EXECUTE FUNCTION "public"."commenter_to_table"();

CREATE OR REPLACE TRIGGER "trg_postshiba_rebalance_on_cluster_row" AFTER INSERT OR DELETE OR UPDATE OF "emails_per_day" ON "public"."postshiba_connection_clusters" FOR EACH ROW EXECUTE FUNCTION "public"."trg_postshiba_rebalance_cluster_row"();

CREATE OR REPLACE TRIGGER "trg_postshiba_rebalance_on_domain_settings" AFTER UPDATE OF "postshiba_volume_mode", "postshiba_sender_cap", "postshiba_connection_id", "postshiba_cluster_id" ON "public"."email_sending_domains" FOR EACH ROW WHEN ((("new"."infra_type" = 'postshiba'::"text") AND (("old"."postshiba_volume_mode" IS DISTINCT FROM "new"."postshiba_volume_mode") OR ("old"."postshiba_sender_cap" IS DISTINCT FROM "new"."postshiba_sender_cap") OR ("old"."postshiba_connection_id" IS DISTINCT FROM "new"."postshiba_connection_id") OR ("old"."postshiba_cluster_id" IS DISTINCT FROM "new"."postshiba_cluster_id")))) EXECUTE FUNCTION "public"."trg_postshiba_rebalance_domain_settings"();

CREATE OR REPLACE TRIGGER "trg_signal_activity_to_table" AFTER INSERT OR UPDATE OF "outcome", "signal_detail", "icp_score" ON "public"."signal_activity_log" FOR EACH ROW EXECUTE FUNCTION "public"."signal_activity_to_table"();

CREATE OR REPLACE TRIGGER "update_postshiba_connection_clusters_updated_at" BEFORE UPDATE ON "public"."postshiba_connection_clusters" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "workflows_guard" BEFORE UPDATE ON "public"."workflows" FOR EACH ROW EXECUTE FUNCTION "public"."workflows_guard"();

ALTER TABLE ONLY "aca_magnet_internal"."actions"
    ADD CONSTRAINT "actions_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "aca_magnet_internal"."threads"("lead_id") ON DELETE CASCADE;

ALTER TABLE ONLY "aca_magnet_internal"."conversation_jobs"
    ADD CONSTRAINT "conversation_jobs_lead_id_action_key_fkey" FOREIGN KEY ("lead_id", "action_key") REFERENCES "aca_magnet_internal"."actions"("lead_id", "action_key") ON DELETE CASCADE;

ALTER TABLE ONLY "aca_magnet_internal"."pilots"
    ADD CONSTRAINT "pilots_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "public"."unipile_campaigns"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "aca_magnet_internal"."qualifications"
    ADD CONSTRAINT "qualifications_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "aca_magnet_internal"."threads"("lead_id") ON DELETE CASCADE;

ALTER TABLE ONLY "aca_magnet_internal"."threads"
    ADD CONSTRAINT "threads_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "aca_magnet_internal"."pilots"("campaign_id") ON DELETE CASCADE;

ALTER TABLE ONLY "aca_magnet_internal"."threads"
    ADD CONSTRAINT "threads_initial_queue_id_fkey" FOREIGN KEY ("initial_queue_id") REFERENCES "public"."unipile_message_queue"("id");

ALTER TABLE ONLY "aca_magnet_internal"."threads"
    ADD CONSTRAINT "threads_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."unipile_leads"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."aca_activation_events"
    ADD CONSTRAINT "aca_activation_events_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."ad_accounts"
    ADD CONSTRAINT "ad_accounts_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "public"."ad_connections"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."ad_accounts"
    ADD CONSTRAINT "ad_accounts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."ad_connections"
    ADD CONSTRAINT "ad_connections_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."ad_metrics_daily"
    ADD CONSTRAINT "ad_metrics_daily_ad_id_fkey" FOREIGN KEY ("ad_id") REFERENCES "public"."ads"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."ad_metrics_daily"
    ADD CONSTRAINT "ad_metrics_daily_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."ads"
    ADD CONSTRAINT "ads_ad_account_id_fkey" FOREIGN KEY ("ad_account_id") REFERENCES "public"."ad_accounts"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."ads"
    ADD CONSTRAINT "ads_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."agent_runners"
    ADD CONSTRAINT "agent_runners_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."agent_runners"
    ADD CONSTRAINT "agent_runners_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."agent_tasks"
    ADD CONSTRAINT "agent_tasks_claimed_by_user_id_fkey" FOREIGN KEY ("claimed_by_user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."agent_tasks"
    ADD CONSTRAINT "agent_tasks_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."agent_tasks"
    ADD CONSTRAINT "agent_tasks_subscription_owner_id_fkey" FOREIGN KEY ("subscription_owner_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."ai_agents"
    ADD CONSTRAINT "ai_agents_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."calendar_youtube_media_limits"
    ADD CONSTRAINT "calendar_youtube_media_limits_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."calendar_youtube_media"
    ADD CONSTRAINT "calendar_youtube_media_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."campaign_trigger_apify_sources"
    ADD CONSTRAINT "campaign_trigger_apify_sources_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."company_investors"
    ADD CONSTRAINT "company_investors_firm_id_fkey" FOREIGN KEY ("firm_id") REFERENCES "public"."vc_firms"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."competitor_ads"
    ADD CONSTRAINT "competitor_ads_competitor_id_fkey" FOREIGN KEY ("competitor_id") REFERENCES "public"."workspace_competitors"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."competitor_ads"
    ADD CONSTRAINT "competitor_ads_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."competitor_ads"
    ADD CONSTRAINT "competitor_ads_scrape_id_fkey" FOREIGN KEY ("scrape_id") REFERENCES "public"."creative_scrapes"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."contact_fit_checks"
    ADD CONSTRAINT "contact_fit_checks_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "public"."crm_contacts"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."contact_fit_checks"
    ADD CONSTRAINT "contact_fit_checks_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."content_ideas"
    ADD CONSTRAINT "content_ideas_creative_brief_id_fkey" FOREIGN KEY ("creative_brief_id") REFERENCES "public"."creative_briefs"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."content_ideas"
    ADD CONSTRAINT "content_ideas_creative_concept_id_fkey" FOREIGN KEY ("creative_concept_id") REFERENCES "public"."creative_concepts"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."creative_angles"
    ADD CONSTRAINT "creative_angles_icp_id_fkey" FOREIGN KEY ("icp_id") REFERENCES "public"."library_icps"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."creative_angles"
    ADD CONSTRAINT "creative_angles_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."creative_angles"
    ADD CONSTRAINT "creative_angles_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."library_products"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."creative_assets"
    ADD CONSTRAINT "creative_assets_brief_id_fkey" FOREIGN KEY ("brief_id") REFERENCES "public"."creative_briefs"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."creative_assets"
    ADD CONSTRAINT "creative_assets_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."creative_assets"
    ADD CONSTRAINT "creative_assets_publish_queue_id_fkey" FOREIGN KEY ("publish_queue_id") REFERENCES "public"."publish_queue"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."creative_briefs"
    ADD CONSTRAINT "creative_briefs_angle_id_fkey" FOREIGN KEY ("angle_id") REFERENCES "public"."creative_angles"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."creative_briefs"
    ADD CONSTRAINT "creative_briefs_concept_id_fkey" FOREIGN KEY ("concept_id") REFERENCES "public"."creative_concepts"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."creative_briefs"
    ADD CONSTRAINT "creative_briefs_content_idea_id_fkey" FOREIGN KEY ("content_idea_id") REFERENCES "public"."content_ideas"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."creative_briefs"
    ADD CONSTRAINT "creative_briefs_hook_id_fkey" FOREIGN KEY ("hook_id") REFERENCES "public"."creative_hooks"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."creative_briefs"
    ADD CONSTRAINT "creative_briefs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."creative_briefs"
    ADD CONSTRAINT "creative_briefs_test_id_fkey" FOREIGN KEY ("test_id") REFERENCES "public"."creative_tests"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."creative_concepts"
    ADD CONSTRAINT "creative_concepts_angle_id_fkey" FOREIGN KEY ("angle_id") REFERENCES "public"."creative_angles"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."creative_concepts"
    ADD CONSTRAINT "creative_concepts_content_idea_id_fkey" FOREIGN KEY ("content_idea_id") REFERENCES "public"."content_ideas"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."creative_concepts"
    ADD CONSTRAINT "creative_concepts_format_id_fkey" FOREIGN KEY ("format_id") REFERENCES "public"."creative_formats"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."creative_concepts"
    ADD CONSTRAINT "creative_concepts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."creative_counters"
    ADD CONSTRAINT "creative_counters_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."creative_formats"
    ADD CONSTRAINT "creative_formats_blueprint_id_fkey" FOREIGN KEY ("blueprint_id") REFERENCES "public"."blueprints"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."creative_formats"
    ADD CONSTRAINT "creative_formats_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."creative_hooks"
    ADD CONSTRAINT "creative_hooks_angle_id_fkey" FOREIGN KEY ("angle_id") REFERENCES "public"."creative_angles"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."creative_hooks"
    ADD CONSTRAINT "creative_hooks_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."creative_scrapes"
    ADD CONSTRAINT "creative_scrapes_competitor_id_fkey" FOREIGN KEY ("competitor_id") REFERENCES "public"."workspace_competitors"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."creative_scrapes"
    ADD CONSTRAINT "creative_scrapes_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."creative_settings"
    ADD CONSTRAINT "creative_settings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."creative_tests"
    ADD CONSTRAINT "creative_tests_log_id_fkey" FOREIGN KEY ("log_id") REFERENCES "public"."workspace_log"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."creative_tests"
    ADD CONSTRAINT "creative_tests_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."creative_tests"
    ADD CONSTRAINT "creative_tests_winner_fk" FOREIGN KEY ("winner_brief_id") REFERENCES "public"."creative_briefs"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."crm_contact_phone_candidates"
    ADD CONSTRAINT "crm_contact_phone_candidates_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "public"."crm_contacts"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."crm_contact_phone_candidates"
    ADD CONSTRAINT "crm_contact_phone_candidates_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."customer_reviews"
    ADD CONSTRAINT "customer_reviews_competitor_id_fkey" FOREIGN KEY ("competitor_id") REFERENCES "public"."workspace_competitors"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."customer_reviews"
    ADD CONSTRAINT "customer_reviews_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."customer_reviews"
    ADD CONSTRAINT "customer_reviews_scrape_id_fkey" FOREIGN KEY ("scrape_id") REFERENCES "public"."creative_scrapes"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."cyber_lead_scan_queue"
    ADD CONSTRAINT "cyber_lead_scan_queue_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "public"."crm_contacts"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."cyber_lead_scan_queue"
    ADD CONSTRAINT "cyber_lead_scan_queue_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."direct_meta_post_preparations"
    ADD CONSTRAINT "direct_meta_post_preparations_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "public"."direct_publishing_accounts"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."direct_meta_post_preparations"
    ADD CONSTRAINT "direct_meta_post_preparations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."direct_meta_post_preparations"
    ADD CONSTRAINT "direct_meta_post_preparations_queue_id_fkey" FOREIGN KEY ("queue_id") REFERENCES "public"."publish_queue"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."direct_publishing_accounts"
    ADD CONSTRAINT "direct_publishing_accounts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."direct_publishing_attempts"
    ADD CONSTRAINT "direct_publishing_attempts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."direct_publishing_attempts"
    ADD CONSTRAINT "direct_publishing_attempts_queue_id_fkey" FOREIGN KEY ("queue_id") REFERENCES "public"."publish_queue"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."direct_publishing_oauth_states"
    ADD CONSTRAINT "direct_publishing_oauth_states_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."direct_publishing_oauth_states"
    ADD CONSTRAINT "direct_publishing_oauth_states_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."direct_youtube_first_comments"
    ADD CONSTRAINT "direct_youtube_first_comments_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "public"."direct_publishing_accounts"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."direct_youtube_first_comments"
    ADD CONSTRAINT "direct_youtube_first_comments_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."direct_youtube_first_comments"
    ADD CONSTRAINT "direct_youtube_first_comments_queue_id_fkey" FOREIGN KEY ("queue_id") REFERENCES "public"."publish_queue"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."direct_youtube_transfers"
    ADD CONSTRAINT "direct_youtube_transfers_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."direct_youtube_transfers"
    ADD CONSTRAINT "direct_youtube_transfers_queue_id_fkey" FOREIGN KEY ("queue_id") REFERENCES "public"."publish_queue"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."gtm_campaign_plans"
    ADD CONSTRAINT "gtm_campaign_plans_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."linkedin_creative_findings"
    ADD CONSTRAINT "linkedin_creative_findings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."linkedin_creative_scan_settings"
    ADD CONSTRAINT "linkedin_creative_scan_settings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."linkedin_lead_magnet_public_backfill"
    ADD CONSTRAINT "linkedin_lead_magnet_public_backfill_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."unipile_leads"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."linkedin_received_requests"
    ADD CONSTRAINT "linkedin_received_requests_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "public"."unipile_accounts"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."linkedin_received_requests"
    ADD CONSTRAINT "linkedin_received_requests_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."list_column_runs"
    ADD CONSTRAINT "list_column_runs_column_id_fkey" FOREIGN KEY ("column_id") REFERENCES "public"."list_columns"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."list_column_runs"
    ADD CONSTRAINT "list_column_runs_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."list_column_runs"
    ADD CONSTRAINT "list_column_runs_list_id_fkey" FOREIGN KEY ("list_id") REFERENCES "public"."lead_lists"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."list_column_runs"
    ADD CONSTRAINT "list_column_runs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."list_column_runs"
    ADD CONSTRAINT "list_column_runs_subscription_owner_id_fkey" FOREIGN KEY ("subscription_owner_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."list_columns"
    ADD CONSTRAINT "list_columns_list_id_fkey" FOREIGN KEY ("list_id") REFERENCES "public"."lead_lists"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."list_columns"
    ADD CONSTRAINT "list_columns_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."list_rows"
    ADD CONSTRAINT "list_rows_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "public"."crm_contacts"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."list_rows"
    ADD CONSTRAINT "list_rows_list_id_fkey" FOREIGN KEY ("list_id") REFERENCES "public"."lead_lists"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."list_rows"
    ADD CONSTRAINT "list_rows_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."messaging_registrations"
    ADD CONSTRAINT "messaging_registrations_api_key_id_fkey" FOREIGN KEY ("api_key_id") REFERENCES "public"."api_keys"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."messaging_registrations"
    ADD CONSTRAINT "messaging_registrations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."meta_ads_oauth_states"
    ADD CONSTRAINT "meta_ads_oauth_states_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."meta_ads_oauth_states"
    ADD CONSTRAINT "meta_ads_oauth_states_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."meta_lead_import_receipts"
    ADD CONSTRAINT "meta_lead_import_receipts_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "public"."crm_contacts"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."meta_lead_import_receipts"
    ADD CONSTRAINT "meta_lead_import_receipts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."meta_page_connections"
    ADD CONSTRAINT "meta_page_connections_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."organization_settings"
    ADD CONSTRAINT "organization_settings_cyber_leads_list_id_fkey" FOREIGN KEY ("cyber_leads_list_id") REFERENCES "public"."lead_lists"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."plusvibe_campaign_links"
    ADD CONSTRAINT "plusvibe_campaign_links_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "public"."email_tool_connections"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."plusvibe_campaign_links"
    ADD CONSTRAINT "plusvibe_campaign_links_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."plusvibe_campaign_links"
    ADD CONSTRAINT "plusvibe_campaign_links_sequence_id_fkey" FOREIGN KEY ("sequence_id") REFERENCES "public"."email_sequences"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."plusvibe_webhook_events"
    ADD CONSTRAINT "plusvibe_webhook_events_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "public"."email_tool_connections"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."postshiba_connection_clusters"
    ADD CONSTRAINT "postshiba_connection_clusters_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "public"."postshiba_connections"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."postshiba_connection_clusters"
    ADD CONSTRAINT "postshiba_connection_clusters_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."skool_claim_codes"
    ADD CONSTRAINT "skool_claim_codes_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."skool_members"
    ADD CONSTRAINT "skool_members_claimed_organization_id_fkey" FOREIGN KEY ("claimed_organization_id") REFERENCES "public"."organizations"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."table_configuration_versions"
    ADD CONSTRAINT "table_configuration_versions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."table_configuration_versions"
    ADD CONSTRAINT "table_configuration_versions_list_id_fkey" FOREIGN KEY ("list_id") REFERENCES "public"."lead_lists"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."table_configuration_versions"
    ADD CONSTRAINT "table_configuration_versions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."table_dedupe_rules"
    ADD CONSTRAINT "table_dedupe_rules_column_id_fkey" FOREIGN KEY ("column_id") REFERENCES "public"."list_columns"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."table_dedupe_rules"
    ADD CONSTRAINT "table_dedupe_rules_list_id_fkey" FOREIGN KEY ("list_id") REFERENCES "public"."lead_lists"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."table_dedupe_rules"
    ADD CONSTRAINT "table_dedupe_rules_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."table_dependency_reruns"
    ADD CONSTRAINT "table_dependency_reruns_column_id_fkey" FOREIGN KEY ("column_id") REFERENCES "public"."list_columns"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."table_dependency_reruns"
    ADD CONSTRAINT "table_dependency_reruns_row_id_fkey" FOREIGN KEY ("row_id") REFERENCES "public"."list_rows"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."table_dependency_reruns"
    ADD CONSTRAINT "table_dependency_reruns_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "public"."list_column_runs"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."table_http_attempts"
    ADD CONSTRAINT "table_http_attempts_column_id_fkey" FOREIGN KEY ("column_id") REFERENCES "public"."list_columns"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."table_http_attempts"
    ADD CONSTRAINT "table_http_attempts_row_id_fkey" FOREIGN KEY ("row_id") REFERENCES "public"."list_rows"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."table_http_attempts"
    ADD CONSTRAINT "table_http_attempts_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "public"."list_column_runs"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."table_http_credentials"
    ADD CONSTRAINT "table_http_credentials_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."table_http_import_states"
    ADD CONSTRAINT "table_http_import_states_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "public"."table_import_jobs"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."table_http_refresh_identities"
    ADD CONSTRAINT "table_http_refresh_identities_list_id_fkey" FOREIGN KEY ("list_id") REFERENCES "public"."lead_lists"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."table_http_refresh_identities"
    ADD CONSTRAINT "table_http_refresh_identities_row_id_fkey" FOREIGN KEY ("row_id") REFERENCES "public"."list_rows"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."table_import_jobs"
    ADD CONSTRAINT "table_import_jobs_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."table_import_jobs"
    ADD CONSTRAINT "table_import_jobs_list_id_fkey" FOREIGN KEY ("list_id") REFERENCES "public"."lead_lists"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."table_import_jobs"
    ADD CONSTRAINT "table_import_jobs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."table_promote_jobs"
    ADD CONSTRAINT "table_promote_jobs_list_id_fkey" FOREIGN KEY ("list_id") REFERENCES "public"."lead_lists"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."table_promote_jobs"
    ADD CONSTRAINT "table_promote_jobs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."table_promote_jobs"
    ADD CONSTRAINT "table_promote_jobs_target_list_id_fkey" FOREIGN KEY ("target_list_id") REFERENCES "public"."lead_lists"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."table_saved_views"
    ADD CONSTRAINT "table_saved_views_list_id_fkey" FOREIGN KEY ("list_id") REFERENCES "public"."lead_lists"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."table_saved_views"
    ADD CONSTRAINT "table_saved_views_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."table_source_refreshes"
    ADD CONSTRAINT "table_source_refreshes_list_id_fkey" FOREIGN KEY ("list_id") REFERENCES "public"."lead_lists"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."table_waterfall_presets"
    ADD CONSTRAINT "table_waterfall_presets_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."table_webhooks"
    ADD CONSTRAINT "table_webhooks_list_id_fkey" FOREIGN KEY ("list_id") REFERENCES "public"."lead_lists"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."table_workflow_presets"
    ADD CONSTRAINT "table_workflow_presets_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."table_workflow_presets"
    ADD CONSTRAINT "table_workflow_presets_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."unipile_campaigns"
    ADD CONSTRAINT "unipile_campaigns_table_id_fkey" FOREIGN KEY ("table_id") REFERENCES "public"."lead_lists"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."unipile_campaigns"
    ADD CONSTRAINT "unipile_campaigns_workflow_id_fkey" FOREIGN KEY ("workflow_id") REFERENCES "public"."workflows"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."vc_people"
    ADD CONSTRAINT "vc_people_firm_id_fkey" FOREIGN KEY ("firm_id") REFERENCES "public"."vc_firms"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."vc_portfolio_companies"
    ADD CONSTRAINT "vc_portfolio_companies_firm_id_fkey" FOREIGN KEY ("firm_id") REFERENCES "public"."vc_firms"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."vc_referral_jobs"
    ADD CONSTRAINT "vc_referral_jobs_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."vc_referral_jobs"
    ADD CONSTRAINT "vc_referral_jobs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."vc_referral_jobs"
    ADD CONSTRAINT "vc_referral_jobs_partners_list_id_fkey" FOREIGN KEY ("partners_list_id") REFERENCES "public"."lead_lists"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."vc_referral_jobs"
    ADD CONSTRAINT "vc_referral_jobs_portfolio_list_id_fkey" FOREIGN KEY ("portfolio_list_id") REFERENCES "public"."lead_lists"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."vc_referral_jobs"
    ADD CONSTRAINT "vc_referral_jobs_source_list_id_fkey" FOREIGN KEY ("source_list_id") REFERENCES "public"."lead_lists"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."voc_snippets"
    ADD CONSTRAINT "voc_snippets_icp_id_fkey" FOREIGN KEY ("icp_id") REFERENCES "public"."library_icps"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."voc_snippets"
    ADD CONSTRAINT "voc_snippets_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."voc_snippets"
    ADD CONSTRAINT "voc_snippets_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."library_products"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."workflow_run_steps"
    ADD CONSTRAINT "workflow_run_steps_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "public"."workflow_runs"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."workflow_runs"
    ADD CONSTRAINT "workflow_runs_workflow_id_fkey" FOREIGN KEY ("workflow_id") REFERENCES "public"."workflows"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."workflow_versions"
    ADD CONSTRAINT "workflow_versions_workflow_id_fkey" FOREIGN KEY ("workflow_id") REFERENCES "public"."workflows"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."workflows"
    ADD CONSTRAINT "workflows_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."workflows"
    ADD CONSTRAINT "workflows_trigger_list_id_fkey" FOREIGN KEY ("trigger_list_id") REFERENCES "public"."lead_lists"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."workspace_competitors"
    ADD CONSTRAINT "workspace_competitors_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."workspace_context_sections"
    ADD CONSTRAINT "workspace_context_sections_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."workspace_log"
    ADD CONSTRAINT "workspace_log_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE "aca_magnet_internal"."qualifications" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "GTM plan organization readers" ON "public"."gtm_campaign_plans" FOR SELECT TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members can view org cyber lead scans" ON "public"."cyber_lead_scan_queue" FOR SELECT TO "authenticated" USING (("organization_id" IN ( SELECT "om"."organization_id"
   FROM "public"."organization_members" "om"
  WHERE ("om"."user_id" = "auth"."uid"()))));

CREATE POLICY "Members delete creative_angles" ON "public"."creative_angles" FOR DELETE TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members delete creative_assets" ON "public"."creative_assets" FOR DELETE TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members delete creative_briefs" ON "public"."creative_briefs" FOR DELETE TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members delete creative_concepts" ON "public"."creative_concepts" FOR DELETE TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members delete creative_formats" ON "public"."creative_formats" FOR DELETE TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members delete creative_hooks" ON "public"."creative_hooks" FOR DELETE TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members delete creative_tests" ON "public"."creative_tests" FOR DELETE TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members delete voc_snippets" ON "public"."voc_snippets" FOR DELETE TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members delete workspace_competitors" ON "public"."workspace_competitors" FOR DELETE TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members delete workspace_context_sections" ON "public"."workspace_context_sections" FOR DELETE TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members delete workspace_log" ON "public"."workspace_log" FOR DELETE TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members insert workspace_competitors" ON "public"."workspace_competitors" FOR INSERT TO "authenticated" WITH CHECK (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members insert workspace_context_sections" ON "public"."workspace_context_sections" FOR INSERT TO "authenticated" WITH CHECK (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members insert workspace_log" ON "public"."workspace_log" FOR INSERT TO "authenticated" WITH CHECK (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members read ad_accounts" ON "public"."ad_accounts" FOR SELECT TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members read ad_metrics_daily" ON "public"."ad_metrics_daily" FOR SELECT TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members read ads" ON "public"."ads" FOR SELECT TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members read agent_runners" ON "public"."agent_runners" FOR SELECT TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members read agent_tasks" ON "public"."agent_tasks" FOR SELECT TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members read competitor_ads" ON "public"."competitor_ads" FOR SELECT TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members read creative_angles" ON "public"."creative_angles" FOR SELECT TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members read creative_assets" ON "public"."creative_assets" FOR SELECT TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members read creative_briefs" ON "public"."creative_briefs" FOR SELECT TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members read creative_concepts" ON "public"."creative_concepts" FOR SELECT TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members read creative_formats" ON "public"."creative_formats" FOR SELECT TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members read creative_hooks" ON "public"."creative_hooks" FOR SELECT TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members read creative_scrapes" ON "public"."creative_scrapes" FOR SELECT TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members read creative_settings" ON "public"."creative_settings" FOR SELECT TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members read creative_tests" ON "public"."creative_tests" FOR SELECT TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members read customer_reviews" ON "public"."customer_reviews" FOR SELECT TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members read their org's PostShiba clusters" ON "public"."postshiba_connection_clusters" FOR SELECT TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_accessible_organization_ids"() AS "get_accessible_organization_ids")));

CREATE POLICY "Members read their org's messaging registrations" ON "public"."messaging_registrations" FOR SELECT TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_accessible_organization_ids"() AS "get_accessible_organization_ids")));

CREATE POLICY "Members read voc_snippets" ON "public"."voc_snippets" FOR SELECT TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members read workspace_competitors" ON "public"."workspace_competitors" FOR SELECT TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members read workspace_context_sections" ON "public"."workspace_context_sections" FOR SELECT TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members read workspace_log" ON "public"."workspace_log" FOR SELECT TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members update creative_angles" ON "public"."creative_angles" FOR UPDATE TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached"))) WITH CHECK (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members update creative_assets" ON "public"."creative_assets" FOR UPDATE TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached"))) WITH CHECK (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members update creative_briefs" ON "public"."creative_briefs" FOR UPDATE TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached"))) WITH CHECK (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members update creative_concepts" ON "public"."creative_concepts" FOR UPDATE TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached"))) WITH CHECK (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members update creative_formats" ON "public"."creative_formats" FOR UPDATE TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached"))) WITH CHECK (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members update creative_hooks" ON "public"."creative_hooks" FOR UPDATE TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached"))) WITH CHECK (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members update creative_settings" ON "public"."creative_settings" FOR UPDATE TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached"))) WITH CHECK (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members update creative_tests" ON "public"."creative_tests" FOR UPDATE TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached"))) WITH CHECK (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members update voc_snippets" ON "public"."voc_snippets" FOR UPDATE TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached"))) WITH CHECK (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members update workspace_competitors" ON "public"."workspace_competitors" FOR UPDATE TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached"))) WITH CHECK (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Members update workspace_context_sections" ON "public"."workspace_context_sections" FOR UPDATE TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached"))) WITH CHECK (("organization_id" IN ( SELECT "public"."get_user_org_ids_cached"() AS "get_user_org_ids_cached")));

CREATE POLICY "Org members can view received LinkedIn requests" ON "public"."linkedin_received_requests" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."organization_members" "m"
  WHERE (("m"."organization_id" = "linkedin_received_requests"."organization_id") AND ("m"."user_id" = "auth"."uid"())))));

CREATE POLICY "Org members read phone candidates" ON "public"."crm_contact_phone_candidates" FOR SELECT TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_accessible_organization_ids"() AS "get_accessible_organization_ids")));

CREATE POLICY "Service role manages PostShiba clusters" ON "public"."postshiba_connection_clusters" TO "service_role" USING (true) WITH CHECK (true);

CREATE POLICY "Service role manages messaging registrations" ON "public"."messaging_registrations" TO "service_role" USING (true) WITH CHECK (true);

CREATE POLICY "Service role manages phone candidates" ON "public"."crm_contact_phone_candidates" TO "service_role" USING (true) WITH CHECK (true);

CREATE POLICY "Users can delete their org's API access keys" ON "public"."api_access_keys" FOR DELETE TO "authenticated" USING (("organization_id" = "public"."get_user_organization_id"()));

CREATE POLICY "Users can insert their org's API access keys" ON "public"."api_access_keys" FOR INSERT TO "authenticated" WITH CHECK ((("organization_id" = "public"."get_user_organization_id"()) AND ("user_id" = ( SELECT "auth"."uid"() AS "uid")) AND (("target_organization_id" IS NULL) OR ("target_organization_id" = "organization_id") OR "public"."api_key_target_allowed"("target_organization_id"))));

CREATE POLICY "Users can update their org's API access keys" ON "public"."api_access_keys" FOR UPDATE TO "authenticated" USING (("organization_id" = "public"."get_user_organization_id"())) WITH CHECK (("organization_id" = "public"."get_user_organization_id"()));

CREATE POLICY "Users can view their org's API access keys" ON "public"."api_access_keys" FOR SELECT TO "authenticated" USING (("organization_id" = "public"."get_user_organization_id"()));

ALTER TABLE "public"."aca_activation_events" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."ad_accounts" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."ad_connections" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."ad_metrics_daily" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."ads" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."agent_runners" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."agent_tasks" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."ai_agents" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ai_agents_org_delete" ON "public"."ai_agents" FOR DELETE TO "authenticated" USING ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids"))));

CREATE POLICY "ai_agents_org_insert" ON "public"."ai_agents" FOR INSERT TO "authenticated" WITH CHECK ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids"))));

CREATE POLICY "ai_agents_org_select" ON "public"."ai_agents" FOR SELECT TO "authenticated" USING ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids"))));

CREATE POLICY "ai_agents_org_update" ON "public"."ai_agents" FOR UPDATE TO "authenticated" USING ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids")))) WITH CHECK ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids"))));

ALTER TABLE "public"."calendar_youtube_media" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."calendar_youtube_media_limits" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."campaign_trigger_apify_sources" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "campaign_trigger_apify_sources_member_read" ON "public"."campaign_trigger_apify_sources" FOR SELECT TO "authenticated" USING (("organization_id" IN ( SELECT "om"."organization_id"
   FROM "public"."organization_members" "om"
  WHERE ("om"."user_id" = "auth"."uid"()))));

ALTER TABLE "public"."company_investor_lookups" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."company_investors" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."competitor_ads" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."contact_fit_checks" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "contact_fit_checks_select_members" ON "public"."contact_fit_checks" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."organization_members" "om"
  WHERE (("om"."organization_id" = "contact_fit_checks"."organization_id") AND ("om"."user_id" = "auth"."uid"())))));

CREATE POLICY "contact_fit_checks_service_all" ON "public"."contact_fit_checks" TO "service_role" USING (true) WITH CHECK (true);

ALTER TABLE "public"."creative_angles" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."creative_assets" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."creative_briefs" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."creative_concepts" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."creative_counters" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."creative_formats" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."creative_hooks" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."creative_scrapes" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."creative_settings" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."creative_tests" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."crm_contact_phone_candidates" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."customer_reviews" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."cyber_lead_scan_queue" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."direct_meta_post_preparations" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."direct_publishing_accounts" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."direct_publishing_attempts" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."direct_publishing_oauth_states" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."direct_youtube_first_comments" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."direct_youtube_transfers" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."gtm_campaign_plans" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."import_queue_settings" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."linkedin_creative_findings" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."linkedin_creative_scan_settings" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."linkedin_lead_magnet_public_backfill" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."linkedin_received_requests" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."list_column_runs" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "list_column_runs_org_select" ON "public"."list_column_runs" FOR SELECT TO "authenticated" USING ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids"))));

CREATE POLICY "list_column_runs_org_update" ON "public"."list_column_runs" FOR UPDATE TO "authenticated" USING ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids")))) WITH CHECK (((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids"))) AND ("status" = 'cancelled'::"text")));

ALTER TABLE "public"."list_columns" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "list_columns_org_delete" ON "public"."list_columns" FOR DELETE TO "authenticated" USING ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids"))));

CREATE POLICY "list_columns_org_insert" ON "public"."list_columns" FOR INSERT TO "authenticated" WITH CHECK ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids"))));

CREATE POLICY "list_columns_org_select" ON "public"."list_columns" FOR SELECT TO "authenticated" USING ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids"))));

CREATE POLICY "list_columns_org_update" ON "public"."list_columns" FOR UPDATE TO "authenticated" USING ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids")))) WITH CHECK ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids"))));

ALTER TABLE "public"."list_rows" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "list_rows_org_delete" ON "public"."list_rows" FOR DELETE TO "authenticated" USING ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids"))));

CREATE POLICY "list_rows_org_insert" ON "public"."list_rows" FOR INSERT TO "authenticated" WITH CHECK ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids"))));

CREATE POLICY "list_rows_org_select" ON "public"."list_rows" FOR SELECT TO "authenticated" USING ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids"))));

CREATE POLICY "list_rows_org_update" ON "public"."list_rows" FOR UPDATE TO "authenticated" USING ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids")))) WITH CHECK ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids"))));

ALTER TABLE "public"."messaging_registrations" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."meta_ads_oauth_states" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."meta_lead_import_receipts" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."meta_page_connections" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."phishing_scan_state" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."plusvibe_campaign_links" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "plusvibe_campaign_links_select" ON "public"."plusvibe_campaign_links" FOR SELECT TO "authenticated" USING (("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids")));

ALTER TABLE "public"."plusvibe_webhook_events" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."postshiba_connection_clusters" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "public read published" ON "public"."blog_posts" FOR SELECT USING ((("published_at" IS NOT NULL) AND ("published_at" <= "now"())));

ALTER TABLE "public"."skool_claim_codes" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."skool_members" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."table_configuration_versions" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "table_configuration_versions_add" ON "public"."table_configuration_versions" FOR INSERT TO "authenticated" WITH CHECK ((("created_by" = ( SELECT "auth"."uid"() AS "uid")) AND (EXISTS ( SELECT 1
   FROM "public"."lead_lists" "l"
  WHERE (("l"."id" = "table_configuration_versions"."list_id") AND ("l"."organization_id" = "table_configuration_versions"."organization_id") AND (("l"."source_type")::"text" = 'table'::"text") AND (("l"."organization_id" = ( SELECT "public"."get_user_organization_id"() AS "get_user_organization_id")) OR ("l"."organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids"))))))));

CREATE POLICY "table_configuration_versions_read" ON "public"."table_configuration_versions" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."lead_lists" "l"
  WHERE (("l"."id" = "table_configuration_versions"."list_id") AND ("l"."organization_id" = "table_configuration_versions"."organization_id") AND (("l"."organization_id" = ( SELECT "public"."get_user_organization_id"() AS "get_user_organization_id")) OR ("l"."organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids")))))));

ALTER TABLE "public"."table_dedupe_rules" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "table_dedupe_rules_workspace" ON "public"."table_dedupe_rules" TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."lead_lists" "l"
  WHERE (("l"."id" = "table_dedupe_rules"."list_id") AND ("l"."organization_id" = "table_dedupe_rules"."organization_id") AND (("l"."source_type")::"text" = 'table'::"text") AND (("l"."status")::"text" IS DISTINCT FROM 'archived'::"text"))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM ("public"."lead_lists" "l"
     JOIN "public"."list_columns" "c" ON ((("c"."list_id" = "l"."id") AND ("c"."organization_id" = "l"."organization_id"))))
  WHERE (("l"."id" = "table_dedupe_rules"."list_id") AND ("l"."organization_id" = "table_dedupe_rules"."organization_id") AND ("c"."id" = "table_dedupe_rules"."column_id") AND (("l"."source_type")::"text" = 'table'::"text") AND (("l"."status")::"text" IS DISTINCT FROM 'archived'::"text")))));

ALTER TABLE "public"."table_dependency_reruns" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."table_http_attempts" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."table_http_credentials" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."table_http_import_states" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."table_http_refresh_identities" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."table_import_jobs" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "table_import_jobs_org_select" ON "public"."table_import_jobs" FOR SELECT TO "authenticated" USING ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids"))));

CREATE POLICY "table_import_jobs_org_update" ON "public"."table_import_jobs" FOR UPDATE TO "authenticated" USING ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids")))) WITH CHECK ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids"))));

ALTER TABLE "public"."table_promote_jobs" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "table_promote_jobs_org_cancel" ON "public"."table_promote_jobs" FOR UPDATE TO "authenticated" USING ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids")))) WITH CHECK ((("status" = 'cancelled'::"text") AND (("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids")))));

CREATE POLICY "table_promote_jobs_org_select" ON "public"."table_promote_jobs" FOR SELECT TO "authenticated" USING ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids"))));

ALTER TABLE "public"."table_saved_views" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "table_saved_views_workspace" ON "public"."table_saved_views" TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."lead_lists" "l"
  WHERE (("l"."id" = "table_saved_views"."list_id") AND ("l"."organization_id" = "table_saved_views"."organization_id") AND (("l"."source_type")::"text" = 'table'::"text") AND (("l"."status")::"text" IS DISTINCT FROM 'archived'::"text"))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."lead_lists" "l"
  WHERE (("l"."id" = "table_saved_views"."list_id") AND ("l"."organization_id" = "table_saved_views"."organization_id") AND (("l"."source_type")::"text" = 'table'::"text") AND (("l"."status")::"text" IS DISTINCT FROM 'archived'::"text")))));

ALTER TABLE "public"."table_source_refreshes" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."table_waterfall_presets" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."table_webhooks" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."table_workflow_presets" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "table_workflow_presets_add" ON "public"."table_workflow_presets" FOR INSERT TO "authenticated" WITH CHECK ((("created_by" = ( SELECT "auth"."uid"() AS "uid")) AND (("organization_id" = ( SELECT "public"."get_user_organization_id"() AS "get_user_organization_id")) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids")))));

CREATE POLICY "table_workflow_presets_read" ON "public"."table_workflow_presets" FOR SELECT TO "authenticated" USING ((("organization_id" = ( SELECT "public"."get_user_organization_id"() AS "get_user_organization_id")) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids"))));

ALTER TABLE "public"."vc_firms" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."vc_people" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."vc_portfolio_companies" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."vc_referral_jobs" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "vc_referral_jobs_org_select" ON "public"."vc_referral_jobs" FOR SELECT TO "authenticated" USING ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids"))));

CREATE POLICY "vc_referral_jobs_org_update" ON "public"."vc_referral_jobs" FOR UPDATE TO "authenticated" USING ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids")))) WITH CHECK (((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids"))) AND ("status" = 'cancelled'::"text")));

ALTER TABLE "public"."voc_snippets" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."workflow_run_steps" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "workflow_run_steps_org_select" ON "public"."workflow_run_steps" FOR SELECT TO "authenticated" USING ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids"))));

ALTER TABLE "public"."workflow_runs" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "workflow_runs_org_cancel" ON "public"."workflow_runs" FOR UPDATE TO "authenticated" USING ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids")))) WITH CHECK ((("status" = 'cancelled'::"text") AND (("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids")))));

CREATE POLICY "workflow_runs_org_select" ON "public"."workflow_runs" FOR SELECT TO "authenticated" USING ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids"))));

ALTER TABLE "public"."workflow_versions" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "workflow_versions_org_select" ON "public"."workflow_versions" FOR SELECT TO "authenticated" USING ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids"))));

ALTER TABLE "public"."workflows" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "workflows_org_insert" ON "public"."workflows" FOR INSERT TO "authenticated" WITH CHECK ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids"))));

CREATE POLICY "workflows_org_select" ON "public"."workflows" FOR SELECT TO "authenticated" USING ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids"))));

CREATE POLICY "workflows_org_update" ON "public"."workflows" FOR UPDATE TO "authenticated" USING ((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids")))) WITH CHECK (((("organization_id" = "public"."get_user_organization_id"()) OR ("organization_id" IN ( SELECT "public"."get_user_org_ids"() AS "get_user_org_ids"))) AND ("status" = ANY (ARRAY['draft'::"text", 'paused'::"text", 'live'::"text"]))));

ALTER TABLE "public"."workspace_competitors" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."workspace_context_sections" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."workspace_log" ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA "aca_magnet_internal" TO "service_role";

GRANT USAGE ON SCHEMA "table_workflow_internal" TO "authenticated";

REVOKE ALL ON FUNCTION "aca_magnet_internal"."business_days"("t" timestamp with time zone, "days" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "aca_magnet_internal"."business_days"("t" timestamp with time zone, "days" integer) TO "service_role";

REVOKE ALL ON FUNCTION "aca_magnet_internal"."intent"("t" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "aca_magnet_internal"."manage_thread"() FROM PUBLIC;

GRANT ALL ON FUNCTION "aca_magnet_internal"."manage_thread"() TO "service_role";

REVOKE ALL ON FUNCTION "aca_magnet_internal"."qualify_gtm"("headline" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "aca_magnet_internal"."qualify_gtm"("headline" "text") TO "service_role";

REVOKE ALL ON FUNCTION "aca_magnet_internal"."record_delivery"() FROM PUBLIC;

GRANT ALL ON FUNCTION "aca_magnet_internal"."record_delivery"() TO "service_role";

REVOKE ALL ON FUNCTION "aca_magnet_internal"."run_followups"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."_public_signals_caller_is_admin"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."abandon_zombie_list_building_jobs"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."aca_claim_magnet_conversation"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."aca_claim_magnet_conversation"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."aca_claim_magnet_qualification"("p_organization_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."aca_claim_magnet_qualification"("p_organization_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."aca_finish_magnet_conversation"("p_job_id" "uuid", "p_outcome" "text", "p_reply" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."aca_finish_magnet_conversation"("p_job_id" "uuid", "p_outcome" "text", "p_reply" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."aca_finish_magnet_qualification"("p_lead" "uuid", "p_claim" "uuid", "p_profile_id" "text", "p_headline" "text", "p_outcome" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."aca_finish_magnet_qualification"("p_lead" "uuid", "p_claim" "uuid", "p_profile_id" "text", "p_headline" "text", "p_outcome" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."aca_magnet_followup_dispatch_allowed"("p_queue_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."aca_magnet_followup_dispatch_allowed"("p_queue_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."aca_magnet_followup_manages_lead"("p_lead_id" "uuid", "p_organization_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."aca_magnet_followup_manages_lead"("p_lead_id" "uuid", "p_organization_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."aca_v2_magnet_connection_transition"("p_action" "text", "p_org" "uuid", "p_lead" "uuid", "p_sender" "uuid", "p_member" "text", "p_source" "text", "p_evidence_at" timestamp with time zone) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."aca_v2_magnet_connection_transition"("p_action" "text", "p_org" "uuid", "p_lead" "uuid", "p_sender" "uuid", "p_member" "text", "p_source" "text", "p_evidence_at" timestamp with time zone) TO "service_role";

REVOKE ALL ON FUNCTION "public"."acquire_analysis_slot"("p_organization_id" "uuid", "p_slot_key" "text", "p_limit" integer, "p_lease_seconds" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."acquire_openrouter_slot"("p_organization_id" "uuid", "p_max_requests" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."acquire_webhook_dispatcher_lease"("p_lease" interval) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."add_leads_to_campaign"("p_campaign_id" "uuid", "p_contact_ids" "uuid"[]) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."ai_agents_bump_version"() TO "anon";

GRANT ALL ON FUNCTION "public"."ai_agents_bump_version"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."ai_agents_bump_version"() TO "service_role";

GRANT ALL ON FUNCTION "public"."ai_fit_key"("p_text" "text") TO "anon";

GRANT ALL ON FUNCTION "public"."ai_fit_key"("p_text" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."ai_fit_key"("p_text" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."ai_fit_sample_contacts"("p_org" "uuid", "p_list_ids" "uuid"[], "p_limit" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."ai_fit_sample_contacts"("p_org" "uuid", "p_list_ids" "uuid"[], "p_limit" integer) TO "authenticated";

GRANT ALL ON FUNCTION "public"."ai_fit_sample_contacts"("p_org" "uuid", "p_list_ids" "uuid"[], "p_limit" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."ai_fit_source_ids"("p_org" "uuid", "p_list_ids" "uuid"[]) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."ai_fit_source_ids"("p_org" "uuid", "p_list_ids" "uuid"[]) TO "service_role";

REVOKE ALL ON FUNCTION "public"."ai_fit_summary"("p_org" "uuid", "p_list_ids" "uuid"[], "p_text" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."ai_fit_summary"("p_org" "uuid", "p_list_ids" "uuid"[], "p_text" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."ai_fit_summary"("p_org" "uuid", "p_list_ids" "uuid"[], "p_text" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."ai_fit_unchecked_contacts"("p_org" "uuid", "p_list_ids" "uuid"[], "p_key" "text", "p_limit" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."ai_fit_unchecked_contacts"("p_org" "uuid", "p_list_ids" "uuid"[], "p_key" "text", "p_limit" integer) TO "authenticated";

GRANT ALL ON FUNCTION "public"."ai_fit_unchecked_contacts"("p_org" "uuid", "p_list_ids" "uuid"[], "p_key" "text", "p_limit" integer) TO "service_role";

GRANT ALL ON FUNCTION "public"."api_access_keys_guard_identity"() TO "anon";

GRANT ALL ON FUNCTION "public"."api_access_keys_guard_identity"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."api_access_keys_guard_identity"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."api_key_target_allowed"("p_org_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."api_key_target_allowed"("p_org_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."api_key_target_allowed"("p_org_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."append_table_csv_rows"("p_list_id" "uuid", "p_import_id" "uuid", "p_offset" integer, "p_rows" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."append_table_csv_rows"("p_list_id" "uuid", "p_import_id" "uuid", "p_offset" integer, "p_rows" "jsonb") TO "authenticated";

GRANT ALL ON FUNCTION "public"."append_table_csv_rows"("p_list_id" "uuid", "p_import_id" "uuid", "p_offset" integer, "p_rows" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."apply_domain_probe_outcome"("p_domain_id" "uuid", "p_outcome" "text", "p_reason" "text", "p_source" "text", "p_rest_days" integer, "p_clean_probes_to_healthy" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."apply_http_table_refresh_rows"("p_list_id" "uuid", "p_organization_id" "uuid", "p_job_id" "uuid", "p_identity_field" "text", "p_mode" "text", "p_rows" "jsonb", "p_keys" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."apply_http_table_refresh_rows"("p_list_id" "uuid", "p_organization_id" "uuid", "p_job_id" "uuid", "p_identity_field" "text", "p_mode" "text", "p_rows" "jsonb", "p_keys" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."apply_list_cells"("p_list_id" "uuid", "p_updates" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."apply_list_cells"("p_list_id" "uuid", "p_updates" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."apply_mailbox_metadata_patch"("p_id" "uuid", "p_set" "jsonb", "p_unset" "text"[]) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."apply_phishing_verdict"("p_message_id" "uuid", "p_verdict" "jsonb", "p_contact_tag" "text", "p_contact_fields" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."apply_phishing_verdict"("p_message_id" "uuid", "p_verdict" "jsonb", "p_contact_tag" "text", "p_contact_fields" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."apply_skool_membership"("p_email" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."apply_skool_membership"("p_email" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."approve_signal_review_item"("p_review_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."approve_signup_request"("p_request_id" "uuid", "p_plan_tier" "text", "p_admin_notes" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."auth_user_is_org_admin"("org_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."auth_user_organization_ids"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."auto_progress_account_stage"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."automation_campaign_skip_reasons"("p_campaign_id" "uuid", "p_contact_ids" "uuid"[], "p_gate_list_ids" "uuid"[]) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."automation_campaign_skip_reasons"("p_campaign_id" "uuid", "p_contact_ids" "uuid"[], "p_gate_list_ids" "uuid"[]) TO "authenticated";

GRANT ALL ON FUNCTION "public"."automation_campaign_skip_reasons"("p_campaign_id" "uuid", "p_contact_ids" "uuid"[], "p_gate_list_ids" "uuid"[]) TO "service_role";

REVOKE ALL ON FUNCTION "public"."automation_segment_people"("p_org" "uuid", "p_list_id" "uuid", "p_cap" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."automation_segment_people"("p_org" "uuid", "p_list_id" "uuid", "p_cap" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."bulk_remove_filtered_list_members"("p_list_id" "uuid", "p_filters" "jsonb") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."bulk_remove_list_members"("p_list_id" "uuid", "p_contact_ids" "uuid"[]) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."bulk_set_contact_custom_field"("p_organization_id" "uuid", "p_contact_ids" "uuid"[], "p_field_key" "text", "p_field_value" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."bulk_update_mailbox_owner"("p_ids" "uuid"[], "p_user_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."bulk_update_mailbox_tags"("p_ids" "uuid"[], "p_tags" "text"[], "p_mode" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."bulk_update_mailboxes"("p_ids" "uuid"[], "p_column_updates" "jsonb", "p_metadata_merge" "jsonb") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."bump_email_verification_progress"("p_list_id" "uuid", "p_organization_id" "uuid", "p_total" integer, "p_delta_processed" integer, "p_delta_cache_hits" integer, "p_delta_passes" integer, "p_delta_drops" integer, "p_delta_apify" integer, "p_phase" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."calendar_youtube_media_usage"("p_org" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."calendar_youtube_media_usage"("p_org" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."can_manage_client_org"("target_org_id" "uuid", "required_roles" "text"[]) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."can_user_access_organization"("user_id" "uuid", "org_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."cancel_lb_job_work_items"("p_job_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."cancel_lead_list_processing_contacts"("p_list_id" "uuid", "p_contact_ids" "uuid"[]) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."cancel_lead_list_processing_run"("p_list_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."cancel_scheduled_replies_on_inbound"() TO "anon";

GRANT ALL ON FUNCTION "public"."cancel_scheduled_replies_on_inbound"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."cancel_scheduled_replies_on_inbound"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."check_calendar_youtube_media_reference"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."check_calendar_youtube_media_reference"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."check_organization_quota"("p_org_id" "uuid", "p_count" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."check_provisioning_rate_limit"("p_key" "text", "p_limit" integer, "p_window_seconds" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."check_skool_webhook_secret"("p_secret" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."check_skool_webhook_secret"("p_secret" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."check_unipile_rate_limit"("p_account_id" "uuid", "p_max_per_hour" integer, "p_max_per_day" integer) FROM PUBLIC;

GRANT ALL ON TABLE "public"."agent_tasks" TO "anon";

GRANT ALL ON TABLE "public"."agent_tasks" TO "authenticated";

GRANT ALL ON TABLE "public"."agent_tasks" TO "service_role";

REVOKE ALL ON FUNCTION "public"."claim_agent_tasks"("p_org" "uuid", "p_kinds" "text"[], "p_limit" integer, "p_label" "text", "p_user" "uuid", "p_task_ids" "uuid"[], "p_due_before" timestamp with time zone) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."claim_agent_tasks"("p_org" "uuid", "p_kinds" "text"[], "p_limit" integer, "p_label" "text", "p_user" "uuid", "p_task_ids" "uuid"[], "p_due_before" timestamp with time zone) TO "service_role";

REVOKE ALL ON FUNCTION "public"."claim_apify_leads_import_job"("p_job_id" "uuid", "p_lock_seconds" integer) FROM PUBLIC;

GRANT ALL ON TABLE "public"."calendar_youtube_media" TO "service_role";

REVOKE ALL ON FUNCTION "public"."claim_calendar_youtube_media_cleanup"("p_limit" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."claim_calendar_youtube_media_cleanup"("p_limit" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."claim_contacts_for_moltsets"("p_lead_list_id" "uuid", "p_batch_size" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."claim_contacts_for_quickenrich"("p_lead_list_id" "uuid", "p_batch_size" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."claim_direct_youtube_first_comment"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."claim_direct_youtube_first_comment"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."claim_direct_youtube_transfer"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."claim_direct_youtube_transfer"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."claim_gemini_agent_tasks_v1"("p_org" "uuid", "p_user" "uuid", "p_label" "text", "p_limit" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."claim_gemini_agent_tasks_v1"("p_org" "uuid", "p_user" "uuid", "p_label" "text", "p_limit" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."claim_lb_work_items"("p_worker_id" "text", "p_stage" "text", "p_batch_size" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."claim_lead_list_processing_items"("p_limit" integer, "p_list_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."claim_lead_list_source"("p_source_id" "uuid", "p_lock_seconds" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."claim_linkedin_creative_scans"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."claim_linkedin_creative_scans"() TO "service_role";

GRANT ALL ON TABLE "public"."list_column_runs" TO "anon";

GRANT ALL ON TABLE "public"."list_column_runs" TO "authenticated";

GRANT ALL ON TABLE "public"."list_column_runs" TO "service_role";

REVOKE ALL ON FUNCTION "public"."claim_list_column_run"("p_run_id" "uuid", "p_lease_seconds" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."claim_list_column_run"("p_run_id" "uuid", "p_lease_seconds" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."claim_pack_refresh_job"("p_job_id" "uuid", "p_lock_seconds" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."claim_profile_email_items"("p_batch_size" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."claim_skool_membership"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."claim_skool_membership"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."claim_skool_membership"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."claim_table_http_attempt"("p_run_id" "uuid", "p_row_id" bigint) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."claim_table_http_attempt"("p_run_id" "uuid", "p_row_id" bigint) TO "service_role";

GRANT ALL ON TABLE "public"."table_import_jobs" TO "anon";

GRANT ALL ON TABLE "public"."table_import_jobs" TO "authenticated";

GRANT ALL ON TABLE "public"."table_import_jobs" TO "service_role";

REVOKE ALL ON FUNCTION "public"."claim_table_import_job"("p_job_id" "uuid", "p_lease_seconds" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."claim_table_import_job"("p_job_id" "uuid", "p_lease_seconds" integer) TO "service_role";

GRANT ALL ON TABLE "public"."table_promote_jobs" TO "anon";

GRANT ALL ON TABLE "public"."table_promote_jobs" TO "authenticated";

GRANT ALL ON TABLE "public"."table_promote_jobs" TO "service_role";

REVOKE ALL ON FUNCTION "public"."claim_table_promote_job"("p_job_id" "uuid", "p_lease_seconds" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."claim_table_promote_job"("p_job_id" "uuid", "p_lease_seconds" integer) TO "service_role";

GRANT ALL ON TABLE "public"."vc_referral_jobs" TO "anon";

GRANT ALL ON TABLE "public"."vc_referral_jobs" TO "authenticated";

GRANT ALL ON TABLE "public"."vc_referral_jobs" TO "service_role";

REVOKE ALL ON FUNCTION "public"."claim_vc_referral_job"("p_job_id" "uuid", "p_lease_seconds" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."claim_vc_referral_job"("p_job_id" "uuid", "p_lease_seconds" integer) TO "service_role";

GRANT ALL ON TABLE "public"."workflow_runs" TO "anon";

GRANT ALL ON TABLE "public"."workflow_runs" TO "authenticated";

GRANT ALL ON TABLE "public"."workflow_runs" TO "service_role";

REVOKE ALL ON FUNCTION "public"."claim_workflow_runs"("p_limit" integer, "p_lease_seconds" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."claim_workflow_runs"("p_limit" integer, "p_lease_seconds" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."clean_table_duplicate_rows"("p_list_id" "uuid", "p_column_id" "uuid", "p_expected_count" bigint) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."clean_table_duplicate_rows"("p_list_id" "uuid", "p_column_id" "uuid", "p_expected_count" bigint) TO "authenticated";

GRANT ALL ON FUNCTION "public"."clean_table_duplicate_rows"("p_list_id" "uuid", "p_column_id" "uuid", "p_expected_count" bigint) TO "service_role";

REVOKE ALL ON FUNCTION "public"."cleanup_expired_oauth_states"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."cleanup_expired_web_captures"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."cleanup_old_unipile_job_logs"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."collect_table_dependency_reruns"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."collect_table_dependency_reruns"() TO "service_role";

GRANT ALL ON FUNCTION "public"."comment_watcher_follow_workflow"() TO "anon";

GRANT ALL ON FUNCTION "public"."comment_watcher_follow_workflow"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."comment_watcher_follow_workflow"() TO "service_role";

GRANT ALL ON FUNCTION "public"."commenter_delivery_label"("p_status" "text") TO "anon";

GRANT ALL ON FUNCTION "public"."commenter_delivery_label"("p_status" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."commenter_delivery_label"("p_status" "text") TO "service_role";

GRANT ALL ON FUNCTION "public"."commenter_row_data"("p_lead" "public"."unipile_leads") TO "anon";

GRANT ALL ON FUNCTION "public"."commenter_row_data"("p_lead" "public"."unipile_leads") TO "authenticated";

GRANT ALL ON FUNCTION "public"."commenter_row_data"("p_lead" "public"."unipile_leads") TO "service_role";

GRANT ALL ON FUNCTION "public"."commenter_to_table"() TO "anon";

GRANT ALL ON FUNCTION "public"."commenter_to_table"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."commenter_to_table"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."commenters_table_for"("p_org" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."commenters_table_for"("p_org" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."commit_finder_table_refresh_page"("p_job_id" "uuid", "p_lease" timestamp with time zone, "p_page" integer, "p_rows" "jsonb", "p_count" integer, "p_next_cursor" "text", "p_total" integer, "p_done" boolean) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."commit_finder_table_refresh_page"("p_job_id" "uuid", "p_lease" timestamp with time zone, "p_page" integer, "p_rows" "jsonb", "p_count" integer, "p_next_cursor" "text", "p_total" integer, "p_done" boolean) TO "service_role";

REVOKE ALL ON FUNCTION "public"."commit_http_table_import_page"("p_job_id" "uuid", "p_lease" timestamp with time zone, "p_page" integer, "p_rows" "jsonb", "p_fields" "text"[], "p_fingerprint" "text", "p_next_request" "jsonb", "p_done" boolean) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."commit_http_table_import_page"("p_job_id" "uuid", "p_lease" timestamp with time zone, "p_page" integer, "p_rows" "jsonb", "p_fields" "text"[], "p_fingerprint" "text", "p_next_request" "jsonb", "p_done" boolean) TO "service_role";

REVOKE ALL ON FUNCTION "public"."complete_direct_meta_publishing_connection"("p_organization_id" "uuid", "p_user_id" "uuid", "p_provider" "text", "p_completion_hash" "text", "p_accounts" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."complete_direct_meta_publishing_connection"("p_organization_id" "uuid", "p_user_id" "uuid", "p_provider" "text", "p_completion_hash" "text", "p_accounts" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."complete_direct_publishing"("p_queue_id" "uuid", "p_org" "uuid", "p_post_id" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."complete_direct_publishing"("p_queue_id" "uuid", "p_org" "uuid", "p_post_id" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."complete_generation_job"("p_job_id" "uuid", "p_status" "text", "p_results" "jsonb", "p_errors" "jsonb", "p_total_tokens" integer, "p_total_cost" numeric, "p_duration_ms" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."complete_lb_work_item"("p_item_id" bigint, "p_ok" boolean, "p_err" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."contact_excluded_by_campaign_history"("p_organization_id" "uuid", "p_campaign_id" "uuid", "p_contact_id" "uuid", "p_exclude_other_campaigns" boolean, "p_exclude_same_sender" boolean, "p_sender_account_ids" "uuid"[]) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."contact_open_email_enrollments"("p_contact_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."contact_open_email_enrollments"("p_contact_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."count_filtered_lead_list_members"("p_list_id" "uuid", "p_filters" "jsonb") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."count_table_view_rows"("p_list_id" "uuid", "p_search" "text", "p_filters" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."count_table_view_rows"("p_list_id" "uuid", "p_search" "text", "p_filters" "jsonb") TO "authenticated";

GRANT ALL ON FUNCTION "public"."count_table_view_rows"("p_list_id" "uuid", "p_search" "text", "p_filters" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."create_library_signal_table"("p_org_id" "uuid", "p_name" "text", "p_types" "text"[], "p_countries" "text"[], "p_employee_bands" "text"[], "p_keywords" "text", "p_since_days" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."create_library_signal_table"("p_org_id" "uuid", "p_name" "text", "p_types" "text"[], "p_countries" "text"[], "p_employee_bands" "text"[], "p_keywords" "text", "p_since_days" integer) TO "authenticated";

GRANT ALL ON FUNCTION "public"."create_library_signal_table"("p_org_id" "uuid", "p_name" "text", "p_types" "text"[], "p_countries" "text"[], "p_employee_bands" "text"[], "p_keywords" "text", "p_since_days" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."create_signal_agent_table"("p_org_id" "uuid", "p_name" "text", "p_prompt" "text", "p_entity" "text", "p_schedule" "text", "p_max_rows" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."create_signal_agent_table"("p_org_id" "uuid", "p_name" "text", "p_prompt" "text", "p_entity" "text", "p_schedule" "text", "p_max_rows" integer) TO "authenticated";

GRANT ALL ON FUNCTION "public"."create_signal_agent_table"("p_org_id" "uuid", "p_name" "text", "p_prompt" "text", "p_entity" "text", "p_schedule" "text", "p_max_rows" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."create_signal_table"("p_subscription_ids" "uuid"[], "p_name" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."create_signal_table"("p_subscription_ids" "uuid"[], "p_name" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."create_signal_table"("p_subscription_ids" "uuid"[], "p_name" "text") TO "service_role";

GRANT ALL ON FUNCTION "public"."create_table_http_output_columns"() TO "anon";

GRANT ALL ON FUNCTION "public"."create_table_http_output_columns"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."create_table_http_output_columns"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."creative_strategist_tick"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."creative_strategist_tick"() TO "service_role";

GRANT ALL ON FUNCTION "public"."creative_touch_updated_at"() TO "anon";

GRANT ALL ON FUNCTION "public"."creative_touch_updated_at"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."creative_touch_updated_at"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."crm_contact_ids_by_custom_field"("p_organization_id" "uuid", "p_field_key" "text", "p_operator" "text", "p_value" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."crm_contact_ids_by_custom_question"("p_organization_id" "uuid", "p_question" "text", "p_min_score" numeric) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."decide_signal_table_rows"("p_list_id" "uuid", "p_row_ids" bigint[], "p_except" bigint[], "p_decision" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."decide_signal_table_rows"("p_list_id" "uuid", "p_row_ids" bigint[], "p_except" bigint[], "p_decision" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."decide_signal_table_rows"("p_list_id" "uuid", "p_row_ids" bigint[], "p_except" bigint[], "p_decision" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."delete_list_rows"("p_list_id" "uuid", "p_ids" bigint[], "p_filter" "jsonb", "p_except" bigint[], "p_limit" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."delete_list_rows"("p_list_id" "uuid", "p_ids" bigint[], "p_filter" "jsonb", "p_except" bigint[], "p_limit" integer) TO "authenticated";

GRANT ALL ON FUNCTION "public"."delete_list_rows"("p_list_id" "uuid", "p_ids" bigint[], "p_filter" "jsonb", "p_except" bigint[], "p_limit" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."deliver_table_webhook"("p_list_id" "uuid", "p_secret_hash" "text", "p_body" "text", "p_idempotency_key" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."deliver_table_webhook"("p_list_id" "uuid", "p_secret_hash" "text", "p_body" "text", "p_idempotency_key" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."dismiss_phishing_warning"("p_conversation_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."dismiss_phishing_warning"("p_conversation_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."dismiss_phishing_warning"("p_conversation_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."dispatch_csv_import_jobs"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."dispatch_csv_import_jobs"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."dpc_record_hard_bounce"("p_org_id" "uuid", "p_domain" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."dpc_reset_30d_bounce_window"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."email_analytics_assert_org"("p_org" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."enqueue_auto_run_columns"("p_list_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."enqueue_auto_run_columns"("p_list_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."enqueue_direct_youtube_first_comment"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."enqueue_direct_youtube_first_comment"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."enqueue_lead_list_processing_all"("p_list_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."enqueue_lead_list_processing_contacts"("p_list_id" "uuid", "p_contact_ids" "uuid"[]) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."enqueue_scheduled_signal_columns"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."enqueue_scheduled_signal_columns"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."enqueue_scheduled_table_source_refreshes"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."enqueue_scheduled_table_source_refreshes"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."enqueue_table_dependency_runs"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."enqueue_table_dependency_runs"() TO "service_role";

GRANT ALL ON FUNCTION "public"."enqueue_workflows_on_list_member"() TO "anon";

GRANT ALL ON FUNCTION "public"."enqueue_workflows_on_list_member"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."enqueue_workflows_on_list_member"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."enrich_pool_contacts_from_rows"("p_org_id" "uuid", "p_rows" "jsonb") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."enroll_in_sequence"("p_org_id" "uuid", "p_sequence_id" "uuid", "p_contact_id" "uuid", "p_enrolled_by" "uuid", "p_conversation_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."enroll_smart_list_into_active_campaigns"("p_max_per_campaign" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."enroll_smart_list_into_active_sequences"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."ensure_commenter_columns"("p_table" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."ensure_commenter_columns"("p_table" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."ensure_signal_people_columns"("p_table" "uuid", "p_org" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."ensure_signal_people_columns"("p_table" "uuid", "p_org" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."exit_sequence_enrollment"("p_enrollment_id" "uuid", "p_reason" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."expire_stale_signal_reviews"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."filter_lead_list_member_rows_legacy"("p_list_id" "uuid", "p_filters" "jsonb", "p_limit" integer, "p_offset" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."filter_lead_list_members"("p_list_id" "uuid", "p_filters" "jsonb", "p_page" integer, "p_page_size" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."finish_domain_health_probe"("p_probe_id" "uuid", "p_outcome" "text", "p_trace_status" "text", "p_diagnostic" "text", "p_transport" "text", "p_trace_attempts" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."finish_domain_health_probe"("p_probe_id" "uuid", "p_outcome" "text", "p_trace_status" "text", "p_diagnostic" "text", "p_transport" "text", "p_trace_attempts" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."finish_linkedin_creative_scan"("p_org" "uuid", "p_lease" "uuid", "p_full_scan" boolean, "p_findings" "jsonb", "p_warning" "text", "p_success" boolean) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."finish_linkedin_creative_scan"("p_org" "uuid", "p_lease" "uuid", "p_full_scan" boolean, "p_findings" "jsonb", "p_warning" "text", "p_success" boolean) TO "service_role";

REVOKE ALL ON FUNCTION "public"."finish_table_dependency_reruns"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."finish_table_dependency_reruns"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."finish_table_http_attempt"("p_run_id" "uuid", "p_row_id" bigint, "p_result" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."finish_table_http_attempt"("p_run_id" "uuid", "p_row_id" bigint, "p_result" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_admin_action_logs"("p_organization_id" "uuid", "p_action_type" "text", "p_limit" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_agency_clients_with_metrics"("p_agency_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_all_organizations_with_metrics"("p_type_filter" "text", "p_status_filter" "text", "p_plan_filter" "text", "p_search" "text", "p_include_suspended" boolean) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_branding_by_domain"("p_domain" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_calendar_youtube_r2"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_calendar_youtube_r2"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_channel_limits_summary"("p_organization_id" "uuid", "p_date_range_days" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_child_organizations"("parent_org_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_claude_connection"("p_organization_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_claude_connection"("p_organization_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_claude_connection"("p_organization_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_concept_scoreboard"("p_org" "uuid", "p_since" timestamp with time zone) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_concept_scoreboard"("p_org" "uuid", "p_since" timestamp with time zone) TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_connections_count_by_account"("p_account_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_contact_filter_values"("p_organization_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_contact_filter_values"("p_organization_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_contact_filter_values"("p_organization_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_contact_ids_for_list_filter"("p_organization_id" "uuid", "p_in_list_ids" "uuid"[], "p_exclude_list_ids" "uuid"[]) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_contact_ids_not_in_lists"("p_organization_id" "uuid", "p_exclude_list_ids" "uuid"[]) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_contact_unified_messages"("p_contact_id" "uuid", "p_org_id" "uuid", "p_limit" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_creative_paid_performance"("p_org" "uuid", "p_group_by" "text", "p_since" "date", "p_min_impressions" integer, "p_event" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_creative_paid_performance"("p_org" "uuid", "p_group_by" "text", "p_since" "date", "p_min_impressions" integer, "p_event" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_creative_performance"("p_org" "uuid", "p_group_by" "text", "p_since" timestamp with time zone, "p_min_posts" integer, "p_min_impressions" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_creative_performance"("p_org" "uuid", "p_group_by" "text", "p_since" timestamp with time zone, "p_min_posts" integer, "p_min_impressions" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_decrypted_api_key"("p_organization_id" "uuid", "p_provider" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_direct_linkedin_pilot"("p_organization_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_direct_linkedin_pilot"("p_organization_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_direct_meta_publishing_config"("p_organization_id" "uuid", "p_provider" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_direct_meta_publishing_config"("p_organization_id" "uuid", "p_provider" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_direct_youtube_pilot"("p_organization_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_direct_youtube_pilot"("p_organization_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_effective_daily_limit"("p_organization_id" "uuid", "p_channel" "public"."crm_channel_type", "p_channel_account_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_email_analytics_daily_trend"("p_org" "uuid", "p_start" timestamp with time zone, "p_end" timestamp with time zone, "p_sequence_id" "uuid", "p_mailbox_id" "uuid", "p_tz" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_email_analytics_stats"("p_org" "uuid", "p_start" timestamp with time zone, "p_end" timestamp with time zone, "p_prev_start" timestamp with time zone, "p_prev_end" timestamp with time zone, "p_sequence_id" "uuid", "p_mailbox_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_email_reply_leads"("p_org" "uuid", "p_start" timestamp with time zone, "p_end" timestamp with time zone, "p_sequence_id" "uuid", "p_mailbox_id" "uuid", "p_kind" "text", "p_limit" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_email_sequence_mailbox_ids"("p_org" "uuid", "p_sequence_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_email_sequence_performance"("p_org" "uuid", "p_start" timestamp with time zone, "p_end" timestamp with time zone, "p_mailbox_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_filtered_lead_list_member_ids"("p_list_id" "uuid", "p_filters" "jsonb", "p_limit" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_lead_handoffs_by_contacts"("p_org_id" "uuid", "p_contact_ids" "uuid"[], "p_tool_type" "text", "p_connection_id" "uuid", "p_external_campaign_id" "text", "p_status" "text", "p_deletion_status" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_lead_list_ai_analysis_summary"("p_list_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_lead_list_processing_llm_key_status"("p_list_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_lead_list_processing_provider_fairness"("p_list_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_lead_list_processing_provider_status"("p_list_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_lead_list_processing_status"("p_list_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_managed_meta_ads_app_secret"("p_app_id" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_managed_meta_ads_app_secret"("p_app_id" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_managed_meta_ads_config"("p_organization_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_managed_meta_ads_config"("p_organization_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_managed_meta_operation_config"("p_organization_id" "uuid", "p_capability" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_managed_meta_operation_config"("p_organization_id" "uuid", "p_capability" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_meta_discover_brands"("p_org" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_meta_discover_brands"("p_org" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_next_pool_idea"("p_autopilot_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_next_pool_idea"("p_autopilot_id" "uuid", "p_blueprint_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_or_create_conversation"("p_org_id" "uuid", "p_contact_id" "uuid", "p_channel" "text", "p_channel_account_id" "uuid", "p_external_conversation_id" "text", "p_external_participant_id" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_or_create_conversation"("p_org_id" "uuid", "p_contact_id" "uuid", "p_channel" "text", "p_channel_account_id" "uuid", "p_external_conversation_id" "text", "p_external_participant_id" "text", "p_mailbox_id" "uuid", "p_provider" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_or_create_conversation"("p_org_id" "uuid", "p_contact_id" "uuid", "p_channel" "text", "p_channel_account_id" "uuid", "p_external_conversation_id" "text", "p_external_participant_id" "text", "p_mailbox_id" "uuid", "p_provider" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_or_create_conversation"("p_org_id" "uuid", "p_contact_id" "uuid", "p_channel" "text", "p_channel_account_id" "uuid", "p_external_conversation_id" "text", "p_external_participant_id" "text", "p_mailbox_id" "uuid", "p_provider" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_org_lead_list_workflow_status"("p_org_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_pending_crm_messages"("p_limit" integer, "p_channel" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_pending_unipile_messages"("p_limit" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_pending_webhook_events"("p_limit" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_response_time_stats"("p_org_id" "uuid", "p_days" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_signal_companies"("p_subscription_id" "uuid", "p_limit" integer, "p_offset" integer, "p_search" "text", "p_outcome_filter" "text", "p_sort_by" "text", "p_sort_dir" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_signal_company_detail"("p_subscription_id" "uuid", "p_company_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_signal_funnel"("p_subscription_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_signup_request_stats"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_table_source_refresh"("p_organization_id" "uuid", "p_list_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_table_source_refresh"("p_organization_id" "uuid", "p_list_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_user_storage_path"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."get_user_video_stats"("p_user_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."guard_table_dedupe_value"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."guard_table_dedupe_value"() TO "service_role";

GRANT ALL ON FUNCTION "public"."guard_table_rerun_dependencies"() TO "anon";

GRANT ALL ON FUNCTION "public"."guard_table_rerun_dependencies"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."guard_table_rerun_dependencies"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."import_meta_form_lead_batch"("p_organization_id" "uuid", "p_rows" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."import_meta_form_lead_batch"("p_organization_id" "uuid", "p_rows" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."import_pool_rows_to_list"("p_list_id" "uuid", "p_org_id" "uuid", "p_rows" "jsonb") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."increment_campaign_analytics"("p_organization_id" "uuid", "p_campaign_id" "uuid", "p_account_id" "uuid", "p_metric" "text", "p_value" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."increment_conversation_counters"("p_conversation_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."increment_csv_import_progress"("p_job_id" "uuid", "p_imported_delta" integer, "p_skipped_delta" integer, "p_failed_delta" integer, "p_rows_delta" integer, "p_progress" integer, "p_is_complete" boolean, "p_skip_reasons_missing" integer, "p_skip_reasons_invalid" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."increment_job_progress"("p_job_id" "uuid", "p_increment_completed" boolean, "p_increment_failed" boolean) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."increment_job_progress"("p_job_id" "uuid", "p_current_platform" "text", "p_total" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."increment_organization_usage"("p_org_id" "uuid", "p_count" integer, "p_cost" numeric) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."increment_unipile_campaign_stats"("p_campaign_id" "uuid", "p_leads" integer, "p_dms_sent" integer, "p_dms_failed" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."increment_variant_stat"("p_variant_id" "uuid", "p_column" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."initialize_agency_user_access"("user_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."initialize_campaign_leads"("p_campaign_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."is_sending_domain_sendable"("p_domain_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."is_sending_domain_technically_unusable"("p_domain_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."keep_manual_reply_intent"() TO "anon";

GRANT ALL ON FUNCTION "public"."keep_manual_reply_intent"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."keep_manual_reply_intent"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."kick_csv_import_queue"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."kick_csv_import_queue"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."kick_webhook_dispatcher"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."kick_workflow_runner"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."kick_workflow_runner"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."lead_list_member_page"("p_list_id" "uuid", "p_limit" integer, "p_after_added_at" timestamp with time zone, "p_after_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."lead_list_processing_ready_stages"("p_list_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."lead_list_processing_ready_stages"("p_list_id" "uuid") TO "service_role";

GRANT ALL ON FUNCTION "public"."library_signal_matches"("cfg" "jsonb", "s" "public"."public_signals", "pc" "public"."public_signal_companies") TO "anon";

GRANT ALL ON FUNCTION "public"."library_signal_matches"("cfg" "jsonb", "s" "public"."public_signals", "pc" "public"."public_signal_companies") TO "authenticated";

GRANT ALL ON FUNCTION "public"."library_signal_matches"("cfg" "jsonb", "s" "public"."public_signals", "pc" "public"."public_signal_companies") TO "service_role";

GRANT ALL ON FUNCTION "public"."library_signal_row_data"("s" "public"."public_signals", "pc" "public"."public_signal_companies") TO "anon";

GRANT ALL ON FUNCTION "public"."library_signal_row_data"("s" "public"."public_signals", "pc" "public"."public_signal_companies") TO "authenticated";

GRANT ALL ON FUNCTION "public"."library_signal_row_data"("s" "public"."public_signals", "pc" "public"."public_signal_companies") TO "service_role";

REVOKE ALL ON FUNCTION "public"."link_signal_table"("p_subscription_id" "uuid", "p_table_id" "uuid", "p_name" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."link_signal_table"("p_subscription_id" "uuid", "p_table_id" "uuid", "p_name" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."link_skool_member_to_org"("p_email" "text", "p_org_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."link_skool_member_to_org"("p_email" "text", "p_org_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."list_automations"("p_organization_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."list_automations"("p_organization_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."list_automations"("p_organization_id" "uuid") TO "service_role";

GRANT ALL ON FUNCTION "public"."list_rows_count_del"() TO "anon";

GRANT ALL ON FUNCTION "public"."list_rows_count_del"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."list_rows_count_del"() TO "service_role";

GRANT ALL ON FUNCTION "public"."list_rows_count_ins"() TO "anon";

GRANT ALL ON FUNCTION "public"."list_rows_count_ins"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."list_rows_count_ins"() TO "service_role";

GRANT ALL ON FUNCTION "public"."list_rows_filter_sql"("p_filter" "jsonb") TO "anon";

GRANT ALL ON FUNCTION "public"."list_rows_filter_sql"("p_filter" "jsonb") TO "authenticated";

GRANT ALL ON FUNCTION "public"."list_rows_filter_sql"("p_filter" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."lookup_table_action_rows"("p_organization_id" "uuid", "p_source_list_id" "uuid", "p_target_list_id" "uuid", "p_target_key" "text", "p_match" "jsonb", "p_mode" "text", "p_result_key" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."lookup_table_action_rows"("p_organization_id" "uuid", "p_source_list_id" "uuid", "p_target_list_id" "uuid", "p_target_key" "text", "p_match" "jsonb", "p_mode" "text", "p_result_key" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."manage_table_outreach_route"("p_org" "uuid", "p_list" "uuid", "p_user" "uuid", "p_action" "text", "p_body" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."manage_table_outreach_route"("p_org" "uuid", "p_list" "uuid", "p_user" "uuid", "p_action" "text", "p_body" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."manage_table_webhook"("p_list_id" "uuid", "p_organization_id" "uuid", "p_action" "text", "p_new_secret_hash" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."manage_table_webhook"("p_list_id" "uuid", "p_organization_id" "uuid", "p_action" "text", "p_new_secret_hash" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."mark_conversation_read"("p_conversation_id" "uuid", "p_user_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."mark_emails_delivered"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."mark_keyword_excluded_conversation"("p_conversation_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."mark_webhook_sent"("p_event_id" "uuid", "p_success" boolean, "p_response_status" integer, "p_response_body" "text", "p_error_message" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."materialize_gtm_plan"("p_org" "uuid", "p_key" "text", "p_plan" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."materialize_gtm_plan"("p_org" "uuid", "p_key" "text", "p_plan" "jsonb") TO "service_role";

GRANT ALL ON FUNCTION "public"."materialize_gtm_plan"("p_org" "uuid", "p_key" "text", "p_plan" "jsonb") TO "authenticated";

REVOKE ALL ON FUNCTION "public"."merge_conversation_metadata"("p_conversation_id" "uuid", "p_metadata_update" "jsonb") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."merge_lead_lists"("p_source_list_ids" "uuid"[], "p_target_list_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."merge_mailbox_metadata"("p_id" "uuid", "p_merge" "jsonb") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."merge_mailbox_smtp_credentials"("p_id" "uuid", "p_encrypted" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."merge_provisioning_build_state"("p_job_id" "uuid", "p_patch" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."merge_provisioning_build_state"("p_job_id" "uuid", "p_patch" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."migrate_linkedin_connections_to_crm"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."next_creative_number"("p_org" "uuid", "p_scope" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."next_creative_number"("p_org" "uuid", "p_scope" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."note_domain_probe_skip"("p_domain_id" "uuid", "p_reason" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."note_domain_probe_skip"("p_domain_id" "uuid", "p_reason" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."org_listens_for_webhook_event"("p_organization_id" "uuid", "p_events" "text"[]) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."original_table_source_import"("p_organization_id" "uuid", "p_list_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."original_table_source_import"("p_organization_id" "uuid", "p_list_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."pause_lead_list_processing"("p_list_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."phishing_scan_candidates"("p_since" timestamp with time zone, "p_until" timestamp with time zone, "p_after_created" timestamp with time zone, "p_after_id" "uuid", "p_organization_id" "uuid", "p_limit" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."phishing_scan_candidates"("p_since" timestamp with time zone, "p_until" timestamp with time zone, "p_after_created" timestamp with time zone, "p_after_id" "uuid", "p_organization_id" "uuid", "p_limit" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."preview_campaign_start"("p_campaign_id" "uuid", "p_contact_ids" "uuid"[], "p_list_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."preview_campaign_start"("p_campaign_id" "uuid", "p_contact_ids" "uuid"[], "p_list_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."preview_campaign_start"("p_campaign_id" "uuid", "p_contact_ids" "uuid"[], "p_list_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."preview_eligible_leads_count"("p_lead_list_id" "uuid", "p_exclusion_list_ids" "uuid"[], "p_exclude_other_campaigns" boolean, "p_organization_id" "uuid", "p_campaign_id" "uuid", "p_exclude_same_sender" boolean, "p_sender_account_ids" "uuid"[]) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."preview_eligible_leads_count_multi"("p_lead_list_ids" "uuid"[], "p_exclusion_list_ids" "uuid"[], "p_exclude_other_campaigns" boolean, "p_organization_id" "uuid", "p_campaign_id" "uuid", "p_exclude_same_sender" boolean, "p_sender_account_ids" "uuid"[]) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."process_channel_stats_refresh_queue"("p_max" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."process_inbox_keyword_sweep_queue"("p_limit" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."progress_warmup"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."promote_queued_email_enrollment_job"("p_sequence_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."promote_queued_email_enrollment_job"("p_sequence_id" "uuid") TO "service_role";

GRANT ALL ON FUNCTION "public"."protect_direct_youtube_transfer"() TO "anon";

GRANT ALL ON FUNCTION "public"."protect_direct_youtube_transfer"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."protect_direct_youtube_transfer"() TO "service_role";

GRANT ALL ON FUNCTION "public"."protect_http_import_job_update"() TO "anon";

GRANT ALL ON FUNCTION "public"."protect_http_import_job_update"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."protect_http_import_job_update"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."prune_api_rate_limits"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."prune_delivery_reconciliation_runs"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."prune_enrichment_provider_request_events"("p_retention" interval) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."prune_lb_mx_throughput"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."prune_webhook_event_log"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."queue_linkedin_creative_scan"("p_org" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."queue_linkedin_creative_scan"("p_org" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."queue_table_source_refresh"("p_organization_id" "uuid", "p_list_id" "uuid", "p_created_by" "uuid", "p_due_only" boolean) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."queue_table_source_refresh"("p_organization_id" "uuid", "p_list_id" "uuid", "p_created_by" "uuid", "p_due_only" boolean) TO "service_role";

REVOKE ALL ON FUNCTION "public"."queue_webhook_event"("p_organization_id" "uuid", "p_event_type" "text", "p_event_data" "jsonb") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."read_table_view_rows"("p_list_id" "uuid", "p_search" "text", "p_filters" "jsonb", "p_sorts" "jsonb", "p_after_id" bigint, "p_offset" integer, "p_limit" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."read_table_view_rows"("p_list_id" "uuid", "p_search" "text", "p_filters" "jsonb", "p_sorts" "jsonb", "p_after_id" bigint, "p_offset" integer, "p_limit" integer) TO "authenticated";

GRANT ALL ON FUNCTION "public"."read_table_view_rows"("p_list_id" "uuid", "p_search" "text", "p_filters" "jsonb", "p_sorts" "jsonb", "p_after_id" bigint, "p_offset" integer, "p_limit" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."reap_lead_list_sources"("p_stale_lock_minutes" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."reap_orphaned_sending_emails"("p_grace_minutes" integer, "p_batch_limit" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."reap_stranded_email_verifications"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."reap_stuck_autopilot_pool_entries"("p_stuck_minutes" integer, "p_max_attempts" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."reclaim_stale_lb_work_items"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."reclaim_stuck_webhook_events"("p_older_than" interval) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."recompute_sending_domain_warmup_day"("p_domain_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."recompute_sending_domain_warmup_day"("p_domain_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."recompute_warmup_day"("p_mailbox_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."record_agent_cells"("p_run" "uuid", "p_processed" integer, "p_found" integer, "p_not_found" integer, "p_errors" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."record_agent_cells"("p_run" "uuid", "p_processed" integer, "p_found" integer, "p_not_found" integer, "p_errors" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."record_limit_hit"("p_org_id" "uuid", "p_limit_type" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."recover_stale_lb_work_items"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."recover_stuck_csv_import_jobs"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."recover_stuck_dm_signals"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."recover_stuck_generations"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."recover_stuck_import_jobs"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."recover_stuck_list_building_jobs"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."refresh_all_campaign_metrics"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."refresh_all_smart_list_counts"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."refresh_warmup_endpoint_health"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."refund_rate_limited_enrichment_request"("p_reservation_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."reinitialize_campaign_leads"("p_campaign_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."reject_signup_request"("p_request_id" "uuid", "p_reason" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."release_analysis_slot"("p_slot_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."release_apify_leads_import_job"("p_job_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."release_expired_agent_tasks"("p_org" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."release_expired_agent_tasks"("p_org" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."release_lead_list_source"("p_source_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."release_pack_refresh_job"("p_job_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."release_webhook_dispatcher_lease"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."remap_leads_on_sequence_change"("p_campaign_id" "uuid", "p_old_node_ids" "text"[]) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."renew_webhook_dispatcher_lease"("p_lease" interval) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."report_enrichment_provider_record"("p_organization_id" "uuid", "p_provider" "text", "p_consumed" boolean) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."reserve_calendar_youtube_media"("p_org" "uuid", "p_uploader" "uuid", "p_file_name" "text", "p_byte_length" bigint, "p_content_type" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."reserve_calendar_youtube_media"("p_org" "uuid", "p_uploader" "uuid", "p_file_name" "text", "p_byte_length" bigint, "p_content_type" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."reserve_enrichment_provider_request"("p_organization_id" "uuid", "p_provider" "text", "p_requests_per_minute" integer, "p_daily_cap" integer, "p_max_wait_ms" integer, "p_list_id" "uuid", "p_records_per_minute" numeric, "p_max_requests_per_minute" integer, "p_min_find_rate" numeric) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."reset_daily_usage"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."reset_email_verification_progress"("p_list_id" "uuid", "p_organization_id" "uuid", "p_total" integer, "p_phase" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."reset_lead_list_processing_run"("p_list_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."reset_monthly_usage"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."reset_response_time_stats"("p_org_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."restart_canceled_lead_processing_run"("p_list_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."resume_lead_list_processing"("p_list_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."retry_failed_lead_list_processing_run"("p_list_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."retry_transient_lead_processing_failures"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."route_lead_list_processing_no_data"("p_list_id" "uuid", "p_destination_type" "text", "p_destination_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."route_lead_list_processing_no_source_data"("p_list_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."route_table_action_rows"("p_organization_id" "uuid", "p_source_list_id" "uuid", "p_source_row_id" bigint, "p_column_id" "uuid", "p_target_list_id" "uuid", "p_mode" "text", "p_target_key" "text", "p_rows" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."route_table_action_rows"("p_organization_id" "uuid", "p_source_list_id" "uuid", "p_source_row_id" bigint, "p_column_id" "uuid", "p_target_list_id" "uuid", "p_mode" "text", "p_target_key" "text", "p_rows" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."save_managed_meta_ads_connection"("p_organization_id" "uuid", "p_user_id" "uuid", "p_app_id" "text", "p_token_encrypted" "text", "p_expires_at" timestamp with time zone, "p_external_user_id" "text", "p_external_user_name" "text", "p_scopes" "text"[], "p_accounts" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."save_managed_meta_ads_connection"("p_organization_id" "uuid", "p_user_id" "uuid", "p_app_id" "text", "p_token_encrypted" "text", "p_expires_at" timestamp with time zone, "p_external_user_id" "text", "p_external_user_name" "text", "p_scopes" "text"[], "p_accounts" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."save_managed_meta_page_connection"("p_organization_id" "uuid", "p_user_id" "uuid", "p_capability" "text", "p_token_encrypted" "text", "p_expires_at" timestamp with time zone) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."save_managed_meta_page_connection"("p_organization_id" "uuid", "p_user_id" "uuid", "p_capability" "text", "p_token_encrypted" "text", "p_expires_at" timestamp with time zone) TO "service_role";

REVOKE ALL ON FUNCTION "public"."save_meta_discover_ads"("p_org" "uuid", "p_ads" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."save_meta_discover_ads"("p_org" "uuid", "p_ads" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."scrub_deleted_mailbox_links"("p_mailbox_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."scrub_disconnected_sender_links"("p_account_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."search_campaign_leads"("p_campaign_id" "uuid", "p_search" "text", "p_status" "text", "p_page" integer, "p_page_size" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."search_campaign_leads"("p_campaign_id" "uuid", "p_search" "text", "p_status" "text", "p_page" integer, "p_page_size" integer, "p_sort_by" "text", "p_sort_dir" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."search_crm_contacts"("p_org_id" "uuid", "p_query" "text", "p_limit" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."search_crm_contacts_keyset"("p_org_id" "uuid", "p_query" "text", "p_after_id" "uuid", "p_limit" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."search_inbox_messages"("p_org_id" "uuid", "p_query" "text", "p_limit" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."search_knowledge_chunks"("p_organization_id" "uuid", "p_document_ids" "uuid"[], "p_query_embedding" "public"."vector", "p_limit" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."search_linkedin_connections"("p_organization_id" "uuid", "p_account_id" "uuid", "p_search_query" "text", "p_limit" integer, "p_offset" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."search_sequence_enrollments"("p_sequence_id" "uuid", "p_search" "text", "p_status" "text", "p_page" integer, "p_page_size" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."seed_lead_list_processing_items"("p_list_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."set_direct_youtube_pilot"("p_organization_id" "uuid", "p_client_id" "text", "p_client_secret" "text", "p_return_origin" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."set_direct_youtube_pilot"("p_organization_id" "uuid", "p_client_id" "text", "p_client_secret" "text", "p_return_origin" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."set_list_cell"("p_list_id" "uuid", "p_row_id" bigint, "p_key" "text", "p_value" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."set_list_cell"("p_list_id" "uuid", "p_row_id" bigint, "p_key" "text", "p_value" "jsonb") TO "authenticated";

GRANT ALL ON FUNCTION "public"."set_list_cell"("p_list_id" "uuid", "p_row_id" bigint, "p_key" "text", "p_value" "jsonb") TO "service_role";

GRANT ALL ON FUNCTION "public"."set_list_cells_bulk"("p_list_id" "uuid", "p_row_ids" bigint[], "p_key" "text", "p_value" "jsonb") TO "anon";

GRANT ALL ON FUNCTION "public"."set_list_cells_bulk"("p_list_id" "uuid", "p_row_ids" bigint[], "p_key" "text", "p_value" "jsonb") TO "authenticated";

GRANT ALL ON FUNCTION "public"."set_list_cells_bulk"("p_list_id" "uuid", "p_row_ids" bigint[], "p_key" "text", "p_value" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."set_list_rows_contact"("p_list_id" "uuid", "p_pairs" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."set_list_rows_contact"("p_list_id" "uuid", "p_pairs" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."set_table_source_refresh"("p_organization_id" "uuid", "p_list_id" "uuid", "p_schedule" "text", "p_mode" "text", "p_identity_field" "text", "p_max_rows" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."set_table_source_refresh"("p_organization_id" "uuid", "p_list_id" "uuid", "p_schedule" "text", "p_mode" "text", "p_identity_field" "text", "p_max_rows" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."settle_direct_youtube_first_comment"("p_queue_id" "uuid", "p_lease_token" "uuid", "p_state" "text", "p_comment_id" "text", "p_message" "text", "p_due_at" timestamp with time zone) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."settle_direct_youtube_first_comment"("p_queue_id" "uuid", "p_lease_token" "uuid", "p_state" "text", "p_comment_id" "text", "p_message" "text", "p_due_at" timestamp with time zone) TO "service_role";

REVOKE ALL ON FUNCTION "public"."settle_direct_youtube_transfer"("p_queue_id" "uuid", "p_lease_token" "uuid", "p_state" "text", "p_bytes_sent" bigint, "p_total_bytes" bigint, "p_video_id" "text", "p_error" "text", "p_next_attempt_at" timestamp with time zone) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."settle_direct_youtube_transfer"("p_queue_id" "uuid", "p_lease_token" "uuid", "p_state" "text", "p_bytes_sent" bigint, "p_total_bytes" bigint, "p_video_id" "text", "p_error" "text", "p_next_attempt_at" timestamp with time zone) TO "service_role";

REVOKE ALL ON FUNCTION "public"."sign_phish_card"("p_body" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."sign_phish_card"("p_body" "text") TO "service_role";

GRANT ALL ON FUNCTION "public"."signal_activity_row_data"("a" "public"."signal_activity_log") TO "anon";

GRANT ALL ON FUNCTION "public"."signal_activity_row_data"("a" "public"."signal_activity_log") TO "authenticated";

GRANT ALL ON FUNCTION "public"."signal_activity_row_data"("a" "public"."signal_activity_log") TO "service_role";

GRANT ALL ON FUNCTION "public"."signal_activity_row_key"("a" "public"."signal_activity_log") TO "anon";

GRANT ALL ON FUNCTION "public"."signal_activity_row_key"("a" "public"."signal_activity_log") TO "authenticated";

GRANT ALL ON FUNCTION "public"."signal_activity_row_key"("a" "public"."signal_activity_log") TO "service_role";

REVOKE ALL ON FUNCTION "public"."signal_activity_to_table"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."signal_activity_to_table"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."signal_enrollment_counts"("p_subscription_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."signal_known_engagements"("p_subscription_id" "uuid", "p_evidence" "text"[]) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."signal_known_engagements"("p_subscription_id" "uuid", "p_evidence" "text"[]) TO "service_role";

GRANT ALL ON FUNCTION "public"."signal_pack_is_people"("p_pack_key" "text") TO "anon";

GRANT ALL ON FUNCTION "public"."signal_pack_is_people"("p_pack_key" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."signal_pack_is_people"("p_pack_key" "text") TO "service_role";

GRANT ALL ON FUNCTION "public"."signal_person_url"("p_data" "jsonb") TO "anon";

GRANT ALL ON FUNCTION "public"."signal_person_url"("p_data" "jsonb") TO "authenticated";

GRANT ALL ON FUNCTION "public"."signal_person_url"("p_data" "jsonb") TO "service_role";

GRANT ALL ON FUNCTION "public"."signal_profile_label"("p_value" "text") TO "anon";

GRANT ALL ON FUNCTION "public"."signal_profile_label"("p_value" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."signal_profile_label"("p_value" "text") TO "service_role";

GRANT ALL ON FUNCTION "public"."signal_schedule_interval"("p_schedule" "text") TO "anon";

GRANT ALL ON FUNCTION "public"."signal_schedule_interval"("p_schedule" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."signal_schedule_interval"("p_schedule" "text") TO "service_role";

GRANT ALL ON FUNCTION "public"."signal_table_for"("p_org" "uuid", "p_subscription_id" "uuid") TO "anon";

GRANT ALL ON FUNCTION "public"."signal_table_for"("p_org" "uuid", "p_subscription_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."signal_table_for"("p_org" "uuid", "p_subscription_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."start_campaign_for_people"("p_campaign_id" "uuid", "p_contact_ids" "uuid"[], "p_list_id" "uuid", "p_follow" boolean) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."start_campaign_for_people"("p_campaign_id" "uuid", "p_contact_ids" "uuid"[], "p_list_id" "uuid", "p_follow" boolean) TO "authenticated";

GRANT ALL ON FUNCTION "public"."start_campaign_for_people"("p_campaign_id" "uuid", "p_contact_ids" "uuid"[], "p_list_id" "uuid", "p_follow" boolean) TO "service_role";

REVOKE ALL ON FUNCTION "public"."start_http_table_import"("p_organization_id" "uuid", "p_created_by" "uuid", "p_name" "text", "p_origin" "text", "p_config" "jsonb", "p_max_rows" integer, "p_fields" "text"[]) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."start_http_table_import"("p_organization_id" "uuid", "p_created_by" "uuid", "p_name" "text", "p_origin" "text", "p_config" "jsonb", "p_max_rows" integer, "p_fields" "text"[]) TO "service_role";

REVOKE ALL ON FUNCTION "public"."stop_sequence_enrollments"("p_sequence_id" "uuid", "p_lead_ids" "uuid"[], "p_reason" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."suggest_inbox_warmup_keywords"("p_org_id" "uuid", "p_days" integer, "p_min_senders" integer, "p_limit" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."sync_autopilot_pool_from_tags"("p_autopilot_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."sync_job_progress"("p_job_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."sync_lead_to_crm"("p_lead_id" "uuid") TO "anon";

GRANT ALL ON FUNCTION "public"."sync_lead_to_crm"("p_lead_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."sync_lead_to_crm"("p_lead_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."sync_library_signal_table"("p_table" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."sync_library_signal_table"("p_table" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."sync_library_signal_tables"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."sync_library_signal_tables"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."sync_linkedin_connection_to_crm"("p_organization_id" "uuid", "p_account_id" "uuid", "p_linkedin_id" "text", "p_linkedin_url" "text", "p_first_name" "text", "p_last_name" "text", "p_full_name" "text", "p_headline" "text", "p_job_title" "text", "p_company" "text", "p_location" "text", "p_profile_picture_url" "text", "p_connected_at" timestamp with time zone, "p_raw_data" "jsonb") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."sync_signal_crm_contacts_to_public_people"("p_lookback" interval) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."table_http_identity_hash"("p_value" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."table_http_identity_hash"("p_value" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."table_outreach_destination"("p_org" "uuid", "p_list" "uuid", "p_kind" "text", "p_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."table_outreach_destination"("p_org" "uuid", "p_list" "uuid", "p_kind" "text", "p_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."table_outreach_rows"("p_org" "uuid", "p_list" "uuid", "p_column" "uuid", "p_cursor" bigint, "p_max" bigint, "p_limit" integer, "p_scope" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."table_outreach_rows"("p_org" "uuid", "p_list" "uuid", "p_column" "uuid", "p_cursor" bigint, "p_max" bigint, "p_limit" integer, "p_scope" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."table_outreach_where"("p_kind" "text", "p_mapping" "jsonb", "p_filters" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."table_outreach_where"("p_kind" "text", "p_mapping" "jsonb", "p_filters" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."table_refresh_interval"("p_schedule" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."table_refresh_interval"("p_schedule" "text") TO "service_role";

GRANT ALL ON FUNCTION "public"."table_rerun_inputs"("p_type" "text", "p_config" "jsonb") TO "anon";

GRANT ALL ON FUNCTION "public"."table_rerun_inputs"("p_type" "text", "p_config" "jsonb") TO "authenticated";

GRANT ALL ON FUNCTION "public"."table_rerun_inputs"("p_type" "text", "p_config" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."table_workflow_action"("p_organization_id" "uuid", "p_list_id" "uuid", "p_action" "text", "p_args" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."table_workflow_action"("p_organization_id" "uuid", "p_list_id" "uuid", "p_action" "text", "p_args" "jsonb") TO "authenticated";

GRANT ALL ON FUNCTION "public"."table_workflow_action"("p_organization_id" "uuid", "p_list_id" "uuid", "p_action" "text", "p_args" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."toggle_conversation_favorite"("p_conversation_id" "uuid", "p_is_favorite" boolean) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."trg_email_enrollment_job_promote_next"() TO "anon";

GRANT ALL ON FUNCTION "public"."trg_email_enrollment_job_promote_next"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."trg_email_enrollment_job_promote_next"() TO "service_role";

GRANT ALL ON FUNCTION "public"."trg_postshiba_rebalance_cluster_row"() TO "anon";

GRANT ALL ON FUNCTION "public"."trg_postshiba_rebalance_cluster_row"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."trg_postshiba_rebalance_cluster_row"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."try_increment_enrichment_daily_usage"("p_organization_id" "uuid", "p_provider" "text", "p_daily_cap" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."unsnooze_expired_conversations"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."update_batch_progress"("p_batch_id" "uuid", "p_completed" integer, "p_total" integer, "p_failed" integer, "p_total_posts" integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."update_clip_video"("p_output_id" "uuid", "p_stage_id" "text", "p_scene_number" integer, "p_video_url" "text", "p_status" "text", "p_completed_at" "text", "p_metrics" "jsonb") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."update_conversation_on_message"("p_conversation_id" "uuid", "p_organization_id" "uuid", "p_last_message_preview" "text", "p_direction" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."update_last_used_identity"("p_user_id" "uuid", "p_identity_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."update_library_signal_table"("p_table" "uuid", "p_patch" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."update_library_signal_table"("p_table" "uuid", "p_patch" "jsonb") TO "authenticated";

GRANT ALL ON FUNCTION "public"."update_library_signal_table"("p_table" "uuid", "p_patch" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."update_scene_image"("p_output_id" "uuid", "p_stage_id" "text", "p_scene_number" integer, "p_image_url" "text", "p_status" "text", "p_completed_at" "text", "p_metrics" "jsonb") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."update_signal_agent_table"("p_table" "uuid", "p_patch" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."update_signal_agent_table"("p_table" "uuid", "p_patch" "jsonb") TO "authenticated";

GRANT ALL ON FUNCTION "public"."update_signal_agent_table"("p_table" "uuid", "p_patch" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."upsert_enrollment_with_cycle"("p_sequence_id" "uuid", "p_lead_id" "uuid", "p_organization_id" "uuid", "p_custom_data" "jsonb", "p_next_send_at" timestamp with time zone, "p_mailbox_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."upsert_signal_people"("p_subscription_id" "uuid", "p_rows" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."upsert_signal_people"("p_subscription_id" "uuid", "p_rows" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."upsert_verified_person"("p" "jsonb") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."warmup_today_counts"("p_mailbox_ids" "uuid"[]) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."workflows_guard"() TO "anon";

GRANT ALL ON FUNCTION "public"."workflows_guard"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."workflows_guard"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."zz_cleanup_load_test"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."zz_cleanup_load_test"() TO "service_role";

REVOKE ALL ON FUNCTION "table_workflow_internal"."queue_formula_refresh"("p_organization_id" "uuid", "p_list_id" "uuid", "p_column_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "table_workflow_internal"."queue_formula_refresh"("p_organization_id" "uuid", "p_list_id" "uuid", "p_column_id" "uuid") TO "authenticated";

GRANT SELECT,INSERT,UPDATE ON TABLE "aca_magnet_internal"."actions" TO "service_role";

GRANT SELECT,INSERT,UPDATE ON TABLE "aca_magnet_internal"."conversation_jobs" TO "service_role";

GRANT SELECT,INSERT,UPDATE ON TABLE "aca_magnet_internal"."pilots" TO "service_role";

GRANT SELECT,INSERT,UPDATE ON TABLE "aca_magnet_internal"."qualifications" TO "service_role";

GRANT SELECT,INSERT,UPDATE ON TABLE "aca_magnet_internal"."threads" TO "service_role";

GRANT ALL ON TABLE "public"."aca_activation_events" TO "service_role";

GRANT ALL ON TABLE "public"."ad_accounts" TO "anon";

GRANT ALL ON TABLE "public"."ad_accounts" TO "authenticated";

GRANT ALL ON TABLE "public"."ad_accounts" TO "service_role";

GRANT ALL ON TABLE "public"."ad_connections" TO "anon";

GRANT ALL ON TABLE "public"."ad_connections" TO "authenticated";

GRANT ALL ON TABLE "public"."ad_connections" TO "service_role";

GRANT ALL ON TABLE "public"."ad_metrics_daily" TO "anon";

GRANT ALL ON TABLE "public"."ad_metrics_daily" TO "authenticated";

GRANT ALL ON TABLE "public"."ad_metrics_daily" TO "service_role";

GRANT ALL ON TABLE "public"."ads" TO "anon";

GRANT ALL ON TABLE "public"."ads" TO "authenticated";

GRANT ALL ON TABLE "public"."ads" TO "service_role";

GRANT ALL ON TABLE "public"."agent_runners" TO "anon";

GRANT ALL ON TABLE "public"."agent_runners" TO "authenticated";

GRANT ALL ON TABLE "public"."agent_runners" TO "service_role";

GRANT ALL ON TABLE "public"."ai_agents" TO "anon";

GRANT ALL ON TABLE "public"."ai_agents" TO "authenticated";

GRANT ALL ON TABLE "public"."ai_agents" TO "service_role";

GRANT ALL ON TABLE "public"."calendar_youtube_media_limits" TO "service_role";

GRANT ALL ON TABLE "public"."campaign_trigger_apify_sources" TO "service_role";

GRANT SELECT ON TABLE "public"."campaign_trigger_apify_sources" TO "authenticated";

GRANT ALL ON TABLE "public"."company_investor_lookups" TO "service_role";

GRANT ALL ON TABLE "public"."company_investors" TO "service_role";

GRANT ALL ON TABLE "public"."competitor_ads" TO "anon";

GRANT ALL ON TABLE "public"."competitor_ads" TO "authenticated";

GRANT ALL ON TABLE "public"."competitor_ads" TO "service_role";

GRANT ALL ON TABLE "public"."contact_fit_checks" TO "anon";

GRANT ALL ON TABLE "public"."contact_fit_checks" TO "authenticated";

GRANT ALL ON TABLE "public"."contact_fit_checks" TO "service_role";

GRANT ALL ON TABLE "public"."creative_angles" TO "anon";

GRANT ALL ON TABLE "public"."creative_angles" TO "authenticated";

GRANT ALL ON TABLE "public"."creative_angles" TO "service_role";

GRANT ALL ON TABLE "public"."creative_assets" TO "anon";

GRANT ALL ON TABLE "public"."creative_assets" TO "authenticated";

GRANT ALL ON TABLE "public"."creative_assets" TO "service_role";

GRANT ALL ON TABLE "public"."creative_briefs" TO "anon";

GRANT ALL ON TABLE "public"."creative_briefs" TO "authenticated";

GRANT ALL ON TABLE "public"."creative_briefs" TO "service_role";

GRANT ALL ON TABLE "public"."creative_concepts" TO "anon";

GRANT ALL ON TABLE "public"."creative_concepts" TO "authenticated";

GRANT ALL ON TABLE "public"."creative_concepts" TO "service_role";

GRANT ALL ON TABLE "public"."creative_counters" TO "anon";

GRANT ALL ON TABLE "public"."creative_counters" TO "authenticated";

GRANT ALL ON TABLE "public"."creative_counters" TO "service_role";

GRANT ALL ON TABLE "public"."creative_formats" TO "anon";

GRANT ALL ON TABLE "public"."creative_formats" TO "authenticated";

GRANT ALL ON TABLE "public"."creative_formats" TO "service_role";

GRANT ALL ON TABLE "public"."creative_hooks" TO "anon";

GRANT ALL ON TABLE "public"."creative_hooks" TO "authenticated";

GRANT ALL ON TABLE "public"."creative_hooks" TO "service_role";

GRANT ALL ON TABLE "public"."creative_scrapes" TO "anon";

GRANT ALL ON TABLE "public"."creative_scrapes" TO "authenticated";

GRANT ALL ON TABLE "public"."creative_scrapes" TO "service_role";

GRANT ALL ON TABLE "public"."creative_settings" TO "anon";

GRANT ALL ON TABLE "public"."creative_settings" TO "authenticated";

GRANT ALL ON TABLE "public"."creative_settings" TO "service_role";

GRANT ALL ON TABLE "public"."creative_tests" TO "anon";

GRANT ALL ON TABLE "public"."creative_tests" TO "authenticated";

GRANT ALL ON TABLE "public"."creative_tests" TO "service_role";

GRANT ALL ON TABLE "public"."crm_contact_phone_candidates" TO "anon";

GRANT ALL ON TABLE "public"."crm_contact_phone_candidates" TO "authenticated";

GRANT ALL ON TABLE "public"."crm_contact_phone_candidates" TO "service_role";

GRANT ALL ON TABLE "public"."customer_reviews" TO "anon";

GRANT ALL ON TABLE "public"."customer_reviews" TO "authenticated";

GRANT ALL ON TABLE "public"."customer_reviews" TO "service_role";

GRANT ALL ON TABLE "public"."cyber_lead_scan_queue" TO "authenticated";

GRANT ALL ON TABLE "public"."cyber_lead_scan_queue" TO "service_role";

GRANT ALL ON TABLE "public"."direct_meta_post_preparations" TO "service_role";

GRANT ALL ON TABLE "public"."direct_publishing_accounts" TO "service_role";

GRANT ALL ON TABLE "public"."direct_publishing_attempts" TO "service_role";

GRANT ALL ON TABLE "public"."direct_publishing_oauth_states" TO "service_role";

GRANT ALL ON TABLE "public"."direct_youtube_first_comments" TO "service_role";

GRANT ALL ON TABLE "public"."direct_youtube_transfers" TO "service_role";

GRANT ALL ON TABLE "public"."gtm_campaign_plans" TO "service_role";

GRANT SELECT ON TABLE "public"."gtm_campaign_plans" TO "authenticated";

GRANT ALL ON TABLE "public"."import_queue_settings" TO "service_role";

GRANT ALL ON TABLE "public"."linkedin_creative_findings" TO "service_role";

GRANT ALL ON TABLE "public"."linkedin_creative_scan_settings" TO "service_role";

GRANT ALL ON TABLE "public"."linkedin_lead_magnet_public_backfill" TO "service_role";

GRANT ALL ON TABLE "public"."linkedin_received_requests" TO "anon";

GRANT ALL ON TABLE "public"."linkedin_received_requests" TO "authenticated";

GRANT ALL ON TABLE "public"."linkedin_received_requests" TO "service_role";

GRANT ALL ON TABLE "public"."list_columns" TO "anon";

GRANT ALL ON TABLE "public"."list_columns" TO "authenticated";

GRANT ALL ON TABLE "public"."list_columns" TO "service_role";

GRANT ALL ON TABLE "public"."list_rows" TO "anon";

GRANT ALL ON TABLE "public"."list_rows" TO "authenticated";

GRANT ALL ON TABLE "public"."list_rows" TO "service_role";

GRANT ALL ON SEQUENCE "public"."list_rows_id_seq" TO "anon";

GRANT ALL ON SEQUENCE "public"."list_rows_id_seq" TO "authenticated";

GRANT ALL ON SEQUENCE "public"."list_rows_id_seq" TO "service_role";

GRANT ALL ON TABLE "public"."messaging_registrations" TO "anon";

GRANT ALL ON TABLE "public"."messaging_registrations" TO "authenticated";

GRANT ALL ON TABLE "public"."messaging_registrations" TO "service_role";

GRANT ALL ON TABLE "public"."meta_ads_oauth_states" TO "service_role";

GRANT ALL ON TABLE "public"."meta_lead_import_receipts" TO "service_role";

GRANT ALL ON TABLE "public"."meta_page_connections" TO "service_role";

GRANT ALL ON TABLE "public"."phishing_scan_state" TO "service_role";

GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."plusvibe_campaign_links" TO "anon";

GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."plusvibe_campaign_links" TO "authenticated";

GRANT ALL ON TABLE "public"."plusvibe_campaign_links" TO "service_role";

GRANT ALL ON TABLE "public"."plusvibe_webhook_events" TO "service_role";

GRANT ALL ON TABLE "public"."postshiba_connection_clusters" TO "service_role";

GRANT SELECT("id") ON TABLE "public"."postshiba_connection_clusters" TO "authenticated";

GRANT SELECT("connection_id") ON TABLE "public"."postshiba_connection_clusters" TO "authenticated";

GRANT SELECT("organization_id") ON TABLE "public"."postshiba_connection_clusters" TO "authenticated";

GRANT SELECT("cluster_id") ON TABLE "public"."postshiba_connection_clusters" TO "authenticated";

GRANT SELECT("cluster_name") ON TABLE "public"."postshiba_connection_clusters" TO "authenticated";

GRANT SELECT("cluster_plan") ON TABLE "public"."postshiba_connection_clusters" TO "authenticated";

GRANT SELECT("cluster_classification") ON TABLE "public"."postshiba_connection_clusters" TO "authenticated";

GRANT SELECT("emails_per_day") ON TABLE "public"."postshiba_connection_clusters" TO "authenticated";

GRANT SELECT("emails_per_hour") ON TABLE "public"."postshiba_connection_clusters" TO "authenticated";

GRANT SELECT("smtp_endpoint") ON TABLE "public"."postshiba_connection_clusters" TO "authenticated";

GRANT SELECT("smtp_username") ON TABLE "public"."postshiba_connection_clusters" TO "authenticated";

GRANT SELECT("status") ON TABLE "public"."postshiba_connection_clusters" TO "authenticated";

GRANT SELECT("created_at") ON TABLE "public"."postshiba_connection_clusters" TO "authenticated";

GRANT SELECT("updated_at") ON TABLE "public"."postshiba_connection_clusters" TO "authenticated";

GRANT ALL ON TABLE "public"."public_signal_eligible_people_cache" TO "service_role";

GRANT ALL ON TABLE "public"."skool_claim_codes" TO "anon";

GRANT ALL ON TABLE "public"."skool_claim_codes" TO "authenticated";

GRANT ALL ON TABLE "public"."skool_claim_codes" TO "service_role";

GRANT ALL ON TABLE "public"."skool_members" TO "anon";

GRANT ALL ON TABLE "public"."skool_members" TO "authenticated";

GRANT ALL ON TABLE "public"."skool_members" TO "service_role";

GRANT ALL ON TABLE "public"."table_configuration_versions" TO "service_role";

GRANT SELECT,INSERT ON TABLE "public"."table_configuration_versions" TO "authenticated";

GRANT ALL ON TABLE "public"."table_dedupe_rules" TO "authenticated";

GRANT ALL ON TABLE "public"."table_dedupe_rules" TO "service_role";

GRANT ALL ON TABLE "public"."table_dependency_reruns" TO "service_role";

GRANT ALL ON TABLE "public"."table_http_attempts" TO "service_role";

GRANT ALL ON TABLE "public"."table_http_credentials" TO "service_role";

GRANT ALL ON TABLE "public"."table_http_import_states" TO "service_role";

GRANT ALL ON TABLE "public"."table_http_refresh_identities" TO "service_role";

GRANT ALL ON TABLE "public"."table_saved_views" TO "authenticated";

GRANT ALL ON TABLE "public"."table_saved_views" TO "service_role";

GRANT ALL ON TABLE "public"."table_source_refreshes" TO "service_role";

GRANT ALL ON TABLE "public"."table_waterfall_presets" TO "service_role";

GRANT ALL ON TABLE "public"."table_webhooks" TO "service_role";

GRANT ALL ON TABLE "public"."table_workflow_presets" TO "service_role";

GRANT SELECT,INSERT ON TABLE "public"."table_workflow_presets" TO "authenticated";

GRANT ALL ON TABLE "public"."vc_firms" TO "service_role";

GRANT ALL ON TABLE "public"."vc_people" TO "service_role";

GRANT ALL ON TABLE "public"."vc_portfolio_companies" TO "service_role";

GRANT ALL ON TABLE "public"."voc_snippets" TO "anon";

GRANT ALL ON TABLE "public"."voc_snippets" TO "authenticated";

GRANT ALL ON TABLE "public"."voc_snippets" TO "service_role";

GRANT ALL ON TABLE "public"."workflow_run_steps" TO "anon";

GRANT ALL ON TABLE "public"."workflow_run_steps" TO "authenticated";

GRANT ALL ON TABLE "public"."workflow_run_steps" TO "service_role";

GRANT ALL ON SEQUENCE "public"."workflow_run_steps_id_seq" TO "anon";

GRANT ALL ON SEQUENCE "public"."workflow_run_steps_id_seq" TO "authenticated";

GRANT ALL ON SEQUENCE "public"."workflow_run_steps_id_seq" TO "service_role";

GRANT ALL ON TABLE "public"."workflow_versions" TO "anon";

GRANT ALL ON TABLE "public"."workflow_versions" TO "authenticated";

GRANT ALL ON TABLE "public"."workflow_versions" TO "service_role";

GRANT ALL ON TABLE "public"."workflows" TO "anon";

GRANT ALL ON TABLE "public"."workflows" TO "authenticated";

GRANT ALL ON TABLE "public"."workflows" TO "service_role";

GRANT ALL ON TABLE "public"."workspace_competitors" TO "anon";

GRANT ALL ON TABLE "public"."workspace_competitors" TO "authenticated";

GRANT ALL ON TABLE "public"."workspace_competitors" TO "service_role";

GRANT ALL ON TABLE "public"."workspace_context_sections" TO "anon";

GRANT ALL ON TABLE "public"."workspace_context_sections" TO "authenticated";

GRANT ALL ON TABLE "public"."workspace_context_sections" TO "service_role";

GRANT ALL ON TABLE "public"."workspace_log" TO "anon";

GRANT ALL ON TABLE "public"."workspace_log" TO "authenticated";

GRANT ALL ON TABLE "public"."workspace_log" TO "service_role";

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('agent-media', 'agent-media', 't', 209715200, '{image/png,image/jpeg,image/webp,image/gif,video/mp4,video/quicktime,video/webm,application/pdf}'::text[]) ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Service role can manage knowledge base files" ON storage.objects AS PERMISSIVE FOR ALL TO service_role USING ((bucket_id = 'knowledge-base'::text)) WITH CHECK ((bucket_id = 'knowledge-base'::text));

-- Remove extra permissions inherited from local Supabase defaults.
REVOKE EXECUTE ON FUNCTION "public"."aca_claim_magnet_conversation"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."aca_claim_magnet_conversation"() FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."aca_claim_magnet_qualification"(p_organization_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."aca_claim_magnet_qualification"(p_organization_id uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."aca_finish_magnet_conversation"(p_job_id uuid, p_outcome text, p_reply text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."aca_finish_magnet_conversation"(p_job_id uuid, p_outcome text, p_reply text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."aca_finish_magnet_qualification"(p_lead uuid, p_claim uuid, p_profile_id text, p_headline text, p_outcome text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."aca_finish_magnet_qualification"(p_lead uuid, p_claim uuid, p_profile_id text, p_headline text, p_outcome text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."aca_magnet_followup_dispatch_allowed"(p_queue_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."aca_magnet_followup_dispatch_allowed"(p_queue_id uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."aca_magnet_followup_manages_lead"(p_lead_id uuid, p_organization_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."aca_magnet_followup_manages_lead"(p_lead_id uuid, p_organization_id uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."aca_v2_magnet_connection_transition"(p_action text, p_org uuid, p_lead uuid, p_sender uuid, p_member text, p_source text, p_evidence_at timestamp with time zone) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."aca_v2_magnet_connection_transition"(p_action text, p_org uuid, p_lead uuid, p_sender uuid, p_member text, p_source text, p_evidence_at timestamp with time zone) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."add_existing_signal_leads_to_list"(p_contact_ids uuid[], p_list_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."add_list_members"(p_organization_id uuid, p_list_id uuid, p_contact_ids uuid[]) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."add_list_members"(p_organization_id uuid, p_list_id uuid, p_contact_ids uuid[]) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."add_public_signal_lead_to_list"(p_signal_id uuid, p_person_id uuid, p_list_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."admit_campaign_trigger_event"(p_event_id uuid, p_enroll boolean) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."admit_campaign_trigger_event"(p_event_id uuid, p_enroll boolean) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."ai_fit_sample_contacts"(p_org uuid, p_list_ids uuid[], p_limit integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."ai_fit_source_ids"(p_org uuid, p_list_ids uuid[]) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."ai_fit_source_ids"(p_org uuid, p_list_ids uuid[]) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."ai_fit_summary"(p_org uuid, p_list_ids uuid[], p_text text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."ai_fit_unchecked_contacts"(p_org uuid, p_list_ids uuid[], p_key text, p_limit integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."api_key_target_allowed"(p_org_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."append_table_csv_rows"(p_list_id uuid, p_import_id uuid, p_offset integer, p_rows jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."apply_http_table_refresh_rows"(p_list_id uuid, p_organization_id uuid, p_job_id uuid, p_identity_field text, p_mode text, p_rows jsonb, p_keys jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."apply_http_table_refresh_rows"(p_list_id uuid, p_organization_id uuid, p_job_id uuid, p_identity_field text, p_mode text, p_rows jsonb, p_keys jsonb) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."apply_list_cells"(p_list_id uuid, p_updates jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."apply_list_cells"(p_list_id uuid, p_updates jsonb) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."apply_phishing_verdict"(p_message_id uuid, p_verdict jsonb, p_contact_tag text, p_contact_fields jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."apply_phishing_verdict"(p_message_id uuid, p_verdict jsonb, p_contact_tag text, p_contact_fields jsonb) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."apply_skool_membership"(p_email text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."apply_skool_membership"(p_email text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."assert_smart_segment_org_access"(p_org_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."automation_campaign_skip_reasons"(p_campaign_id uuid, p_contact_ids uuid[], p_gate_list_ids uuid[]) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."automation_segment_people"(p_org uuid, p_list_id uuid, p_cap integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."automation_segment_people"(p_org uuid, p_list_id uuid, p_cap integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."bulk_import_contacts"(p_organization_id uuid, p_rows jsonb, p_list_id uuid, p_dedupe_on_email boolean, p_default_source text, p_log_activity boolean) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."bulk_import_contacts"(p_organization_id uuid, p_rows jsonb, p_list_id uuid, p_dedupe_on_email boolean, p_default_source text, p_log_activity boolean) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."calendar_youtube_media_usage"(p_org uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."calendar_youtube_media_usage"(p_org uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."cancel_email_enrollment_job"(p_job_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."capture_list_member_campaign_entry"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."capture_list_member_campaign_entry"() FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."check_api_rate_limit"(p_key text, p_limit integer, p_window_seconds integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."check_api_rate_limit"(p_key text, p_limit integer, p_window_seconds integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."check_calendar_youtube_media_reference"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."check_calendar_youtube_media_reference"() FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."check_campaign_completion"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."check_campaign_completion"() FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."check_skool_webhook_secret"(p_secret text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."check_skool_webhook_secret"(p_secret text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."claim_agent_tasks"(p_org uuid, p_kinds text[], p_limit integer, p_label text, p_user uuid, p_task_ids uuid[], p_due_before timestamp with time zone) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."claim_agent_tasks"(p_org uuid, p_kinds text[], p_limit integer, p_label text, p_user uuid, p_task_ids uuid[], p_due_before timestamp with time zone) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."claim_calendar_youtube_media_cleanup"(p_limit integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."claim_calendar_youtube_media_cleanup"(p_limit integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."claim_campaign_trigger_events"(p_limit integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."claim_campaign_trigger_events"(p_limit integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."claim_crm_contacts_for_firmographics"(p_org_id uuid, p_batch_size integer, p_recheck_days integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."claim_crm_contacts_for_firmographics"(p_org_id uuid, p_batch_size integer, p_recheck_days integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."claim_direct_youtube_first_comment"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."claim_direct_youtube_first_comment"() FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."claim_direct_youtube_transfer"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."claim_direct_youtube_transfer"() FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."claim_email_enrollment_job"(p_lease_seconds integer, p_job_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."claim_email_enrollment_job"(p_lease_seconds integer, p_job_id uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."claim_gemini_agent_tasks_v1"(p_org uuid, p_user uuid, p_label text, p_limit integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."claim_gemini_agent_tasks_v1"(p_org uuid, p_user uuid, p_label text, p_limit integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."claim_linkedin_creative_scans"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."claim_linkedin_creative_scans"() FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."claim_list_column_run"(p_run_id uuid, p_lease_seconds integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."claim_list_column_run"(p_run_id uuid, p_lease_seconds integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."claim_pending_dm_work_items"(p_batch_size integer, p_claimed_by text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."claim_pending_dm_work_items"(p_batch_size integer, p_claimed_by text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."claim_public_signal_companies_for_quickenrich"(p_batch_size integer, p_lookback_days integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."claim_public_signal_companies_for_quickenrich"(p_batch_size integer, p_lookback_days integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."claim_public_signal_companies_for_quickenrich_by_company"(p_batch_size integer, p_lookback_days integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."claim_public_signal_companies_for_quickenrich_by_company"(p_batch_size integer, p_lookback_days integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."claim_public_signal_companies_for_quickenrich_personas"(p_batch_size integer, p_lookback_days integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."claim_public_signal_companies_for_quickenrich_personas"(p_batch_size integer, p_lookback_days integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."claim_sequence_send_batch"(p_worker_id text, p_max_orgs integer, p_per_org integer, p_lease_seconds integer, p_exclude_org_ids uuid[]) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."claim_sequence_send_batch"(p_worker_id text, p_max_orgs integer, p_per_org integer, p_lease_seconds integer, p_exclude_org_ids uuid[]) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."claim_signal_company_lookup"(p_provider text, p_name text, p_country text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."claim_signal_company_lookup"(p_provider text, p_name text, p_country text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."claim_signal_identities"(p_limit integer, p_max_attempts integer, p_worker text, p_lease_seconds integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."claim_signal_identities"(p_limit integer, p_max_attempts integer, p_worker text, p_lease_seconds integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."claim_signal_observations"(p_status text, p_limit integer, p_max_attempts integer, p_worker text, p_lease_seconds integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."claim_signal_observations"(p_status text, p_limit integer, p_max_attempts integer, p_worker text, p_lease_seconds integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."claim_skool_membership"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."claim_table_http_attempt"(p_run_id uuid, p_row_id bigint) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."claim_table_http_attempt"(p_run_id uuid, p_row_id bigint) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."claim_table_import_job"(p_job_id uuid, p_lease_seconds integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."claim_table_import_job"(p_job_id uuid, p_lease_seconds integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."claim_table_promote_job"(p_job_id uuid, p_lease_seconds integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."claim_table_promote_job"(p_job_id uuid, p_lease_seconds integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."claim_vc_referral_job"(p_job_id uuid, p_lease_seconds integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."claim_vc_referral_job"(p_job_id uuid, p_lease_seconds integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."claim_warmup_send"(p_from_mailbox_id uuid, p_to_mailbox_id uuid, p_warmup_ref text, p_subject text, p_parent_send_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."claim_warmup_send"(p_from_mailbox_id uuid, p_to_mailbox_id uuid, p_warmup_ref text, p_subject text, p_parent_send_id uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."claim_workflow_runs"(p_limit integer, p_lease_seconds integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."claim_workflow_runs"(p_limit integer, p_lease_seconds integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."clean_table_duplicate_rows"(p_list_id uuid, p_column_id uuid, p_expected_count bigint) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."collect_table_dependency_reruns"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."collect_table_dependency_reruns"() FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."commenters_table_for"(p_org uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."commenters_table_for"(p_org uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."commit_finder_table_refresh_page"(p_job_id uuid, p_lease timestamp with time zone, p_page integer, p_rows jsonb, p_count integer, p_next_cursor text, p_total integer, p_done boolean) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."commit_finder_table_refresh_page"(p_job_id uuid, p_lease timestamp with time zone, p_page integer, p_rows jsonb, p_count integer, p_next_cursor text, p_total integer, p_done boolean) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."commit_http_table_import_page"(p_job_id uuid, p_lease timestamp with time zone, p_page integer, p_rows jsonb, p_fields text[], p_fingerprint text, p_next_request jsonb, p_done boolean) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."commit_http_table_import_page"(p_job_id uuid, p_lease timestamp with time zone, p_page integer, p_rows jsonb, p_fields text[], p_fingerprint text, p_next_request jsonb, p_done boolean) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."complete_direct_meta_publishing_connection"(p_organization_id uuid, p_user_id uuid, p_provider text, p_completion_hash text, p_accounts jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."complete_direct_meta_publishing_connection"(p_organization_id uuid, p_user_id uuid, p_provider text, p_completion_hash text, p_accounts jsonb) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."complete_direct_publishing"(p_queue_id uuid, p_org uuid, p_post_id text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."complete_direct_publishing"(p_queue_id uuid, p_org uuid, p_post_id text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."compute_smart_list_count"(p_list_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."contact_open_email_enrollments"(p_contact_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."contact_open_email_enrollments"(p_contact_id uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."count_table_view_rows"(p_list_id uuid, p_search text, p_filters jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."create_default_pipeline_for_org"(p_org_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."create_email_enrollment_job"(p_org uuid, p_sequence_id uuid, p_list_ids uuid[], p_filters jsonb, p_delay_hours numeric, p_created_by uuid, p_contact_ids uuid[]) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."create_email_enrollment_job"(p_org uuid, p_sequence_id uuid, p_list_ids uuid[], p_filters jsonb, p_delay_hours numeric, p_created_by uuid, p_contact_ids uuid[]) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."create_library_signal_table"(p_org_id uuid, p_name text, p_types text[], p_countries text[], p_employee_bands text[], p_keywords text, p_since_days integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."create_signal_agent_table"(p_org_id uuid, p_name text, p_prompt text, p_entity text, p_schedule text, p_max_rows integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."create_signal_table"(p_subscription_ids uuid[], p_name text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."creative_strategist_tick"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."creative_strategist_tick"() FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."crm_contact_ids_by_email"(p_organization_id uuid, p_email text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."crm_contact_ids_by_email"(p_organization_id uuid, p_email text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."crm_create_pipeline"(p_org_id uuid, p_name text, p_template text, p_copy_from uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."crm_deal_report"(p_org_id uuid, p_pipeline_id uuid, p_from timestamp with time zone, p_to timestamp with time zone, p_owner_user_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."crm_delete_pipeline"(p_pipeline_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."crm_email_quality_matches"(c crm_contacts, p_qualities text[]) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."crm_set_default_pipeline"(p_pipeline_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."decide_signal_table_rows"(p_list_id uuid, p_row_ids bigint[], p_except bigint[], p_decision text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."delete_email_mailboxes"(p_ids uuid[]) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."delete_list_rows"(p_list_id uuid, p_ids bigint[], p_filter jsonb, p_except bigint[], p_limit integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."deliver_table_webhook"(p_list_id uuid, p_secret_hash text, p_body text, p_idempotency_key text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."deliver_table_webhook"(p_list_id uuid, p_secret_hash text, p_body text, p_idempotency_key text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."dismiss_phishing_warning"(p_conversation_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."dispatch_csv_import_jobs"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."dispatch_csv_import_jobs"() FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."email_analytics_period"(p_org uuid, p_start timestamp with time zone, p_end timestamp with time zone, p_sequence_id uuid, p_mailbox_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."email_analytics_period"(p_org uuid, p_start timestamp with time zone, p_end timestamp with time zone, p_sequence_id uuid, p_mailbox_id uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."email_reply_outcome"(p_org uuid, p_email text, p_mailbox_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."email_reply_outcome"(p_org uuid, p_email text, p_mailbox_id uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."enqueue_auto_run_columns"(p_list_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."enqueue_auto_run_columns"(p_list_id uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."enqueue_direct_youtube_first_comment"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."enqueue_direct_youtube_first_comment"() FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."enqueue_scheduled_signal_columns"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."enqueue_scheduled_signal_columns"() FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."enqueue_scheduled_table_source_refreshes"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."enqueue_scheduled_table_source_refreshes"() FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."enqueue_table_dependency_runs"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."enqueue_table_dependency_runs"() FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."enrollment_filter_preview"(p_org uuid, p_list_ids uuid[], p_criteria jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."enrollment_pipeline_inflows"(p_org uuid, p_dest_type text, p_dest_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."ensure_commenter_columns"(p_table uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."ensure_commenter_columns"(p_table uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."ensure_signal_people_columns"(p_table uuid, p_org uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."ensure_signal_people_columns"(p_table uuid, p_org uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."exclude_ideas_from_autopilot"(p_autopilot_id uuid, p_idea_ids uuid[]) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."filter_contact_ids_by_criteria"(p_org uuid, p_ids uuid[], p_criteria jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."filter_contact_ids_by_pipeline_gate"(p_org uuid, p_list_ids uuid[], p_dest_type text, p_dest_id uuid, p_ids uuid[]) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."filter_lead_list_member_rows"(p_list_id uuid, p_filters jsonb, p_limit integer, p_offset integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."filter_lead_list_member_rows_core"(p_list_id uuid, p_filters jsonb, p_limit integer, p_offset integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."find_keyword_excluded_conversations"(p_org_id uuid, p_keywords text[]) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."finish_domain_health_probe"(p_probe_id uuid, p_outcome text, p_trace_status text, p_diagnostic text, p_transport text, p_trace_attempts integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."finish_domain_health_probe"(p_probe_id uuid, p_outcome text, p_trace_status text, p_diagnostic text, p_transport text, p_trace_attempts integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."finish_linkedin_creative_scan"(p_org uuid, p_lease uuid, p_full_scan boolean, p_findings jsonb, p_warning text, p_success boolean) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."finish_linkedin_creative_scan"(p_org uuid, p_lease uuid, p_full_scan boolean, p_findings jsonb, p_warning text, p_success boolean) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."finish_signal_company_lookup"(p_provider text, p_name text, p_country text, p_token uuid, p_outcome text, p_credits integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."finish_signal_company_lookup"(p_provider text, p_name text, p_country text, p_token uuid, p_outcome text, p_credits integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."finish_table_dependency_reruns"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."finish_table_dependency_reruns"() FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."finish_table_http_attempt"(p_run_id uuid, p_row_id bigint, p_result jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."finish_table_http_attempt"(p_run_id uuid, p_row_id bigint, p_result jsonb) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."get_autopilot_fuel"(p_organization_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_blueprint_latest_samples"(p_organization_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_blueprint_run_stats"(p_organization_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_calendar_youtube_r2"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_calendar_youtube_r2"() FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."get_claude_connection"(p_organization_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_concept_scoreboard"(p_org uuid, p_since timestamp with time zone) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_concept_scoreboard"(p_org uuid, p_since timestamp with time zone) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."get_contact_filter_values"(p_organization_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_creative_paid_performance"(p_org uuid, p_group_by text, p_since date, p_min_impressions integer, p_event text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_creative_paid_performance"(p_org uuid, p_group_by text, p_since date, p_min_impressions integer, p_event text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."get_creative_performance"(p_org uuid, p_group_by text, p_since timestamp with time zone, p_min_posts integer, p_min_impressions integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_creative_performance"(p_org uuid, p_group_by text, p_since timestamp with time zone, p_min_posts integer, p_min_impressions integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."get_custom_signal_leads"(p_org_id uuid, p_limit integer, p_offset integer, p_search text, p_signal_types text[], p_has_email boolean, p_max_age_days integer, p_sort_by text, p_sort_dir text, p_employee_bands text[], p_revenue_bands text[], p_industries text[]) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_direct_linkedin_pilot"(p_organization_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_direct_linkedin_pilot"(p_organization_id uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."get_direct_meta_publishing_config"(p_organization_id uuid, p_provider text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_direct_meta_publishing_config"(p_organization_id uuid, p_provider text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."get_direct_youtube_pilot"(p_organization_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_direct_youtube_pilot"(p_organization_id uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."get_domain_delivery_monitoring"(p_domain_id uuid, p_days integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_email_fleet_demand"(p_org uuid, p_tags text[], p_tag_match text, p_sequence_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_filtered_lead_list_member_ids"(p_list_id uuid, p_filters jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_idea_usage"(p_organization_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_lead_list_processing_operational_metrics"(p_list_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_managed_meta_ads_app_secret"(p_app_id text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_managed_meta_ads_app_secret"(p_app_id text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."get_managed_meta_ads_config"(p_organization_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_managed_meta_ads_config"(p_organization_id uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."get_managed_meta_operation_config"(p_organization_id uuid, p_capability text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_managed_meta_operation_config"(p_organization_id uuid, p_capability text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."get_meta_discover_brands"(p_org uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_meta_discover_brands"(p_org uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."get_or_create_conversation"(p_org_id uuid, p_contact_id uuid, p_channel text, p_channel_account_id uuid, p_external_conversation_id text, p_external_participant_id text, p_mailbox_id uuid, p_provider text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_public_signal_company_unfiltered"(p_company_id text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_public_signal_company_unfiltered"(p_company_id text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."get_public_signal_library_companies_page"(p_limit integer, p_offset integer, p_search text, p_type text, p_window text, p_sort_by text, p_sort_dir text, p_employee_bands text[], p_revenue_bands text[], p_industries text[]) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_public_signal_library_people"(p_signal_ids uuid[]) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_public_signal_library_people_page"(p_limit integer, p_offset integer, p_search text, p_type text, p_window text, p_has_email boolean, p_sort_by text, p_sort_dir text, p_employee_bands text[], p_revenue_bands text[], p_industries text[]) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_public_signals_feed_unfiltered"(p_limit integer, p_offset integer, p_search text, p_type text, p_window text, p_sort text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_public_signals_feed_unfiltered"(p_limit integer, p_offset integer, p_search text, p_type text, p_window text, p_sort text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."get_signal_engine_shadow_report"(p_days integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_signal_engine_shadow_report"(p_days integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."get_signal_engine_source_health"(p_hours integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_signal_engine_source_health"(p_hours integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."get_table_source_refresh"(p_organization_id uuid, p_list_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."get_table_source_refresh"(p_organization_id uuid, p_list_id uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."guard_table_dedupe_value"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."guard_table_dedupe_value"() FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."import_meta_form_lead_batch"(p_organization_id uuid, p_rows jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."import_meta_form_lead_batch"(p_organization_id uuid, p_rows jsonb) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."include_ideas_in_autopilot"(p_autopilot_id uuid, p_idea_ids uuid[]) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."increment_mailbox_daily_sent"(p_mailbox_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."increment_mailbox_daily_sent"(p_mailbox_id uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."kick_csv_import_queue"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."kick_csv_import_queue"() FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."kick_email_enrollment_job"(p_job_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."kick_email_enrollment_job"(p_job_id uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."kick_workflow_runner"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."kick_workflow_runner"() FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."lead_list_processing_ready_stages"(p_list_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."lead_list_processing_ready_stages"(p_list_id uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."lead_lists_awaiting_processing"(p_org uuid, p_list_ids uuid[]) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."lead_source_contacts"(p_org_id uuid, p_list_ids uuid[]) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."link_signal_table"(p_subscription_id uuid, p_table_id uuid, p_name text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."link_signal_table"(p_subscription_id uuid, p_table_id uuid, p_name text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."link_skool_member_to_org"(p_email text, p_org_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."link_skool_member_to_org"(p_email text, p_org_id uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."list_automations"(p_organization_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."lookup_table_action_rows"(p_organization_id uuid, p_source_list_id uuid, p_target_list_id uuid, p_target_key text, p_match jsonb, p_mode text, p_result_key text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."lookup_table_action_rows"(p_organization_id uuid, p_source_list_id uuid, p_target_list_id uuid, p_target_key text, p_match jsonb, p_mode text, p_result_key text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."manage_table_outreach_route"(p_org uuid, p_list uuid, p_user uuid, p_action text, p_body jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."manage_table_outreach_route"(p_org uuid, p_list uuid, p_user uuid, p_action text, p_body jsonb) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."manage_table_webhook"(p_list_id uuid, p_organization_id uuid, p_action text, p_new_secret_hash text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."manage_table_webhook"(p_list_id uuid, p_organization_id uuid, p_action text, p_new_secret_hash text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."mark_keyword_excluded_conversations"(p_org_id uuid, p_keywords text[]) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."materialize_gtm_plan"(p_org uuid, p_key text, p_plan jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."materialize_quickenrich_signal_leads"(p_batch_size integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."materialize_quickenrich_signal_leads"(p_batch_size integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."merge_contact_custom_fields"(p_organization_id uuid, p_contact_id uuid, p_patch jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."merge_provisioning_build_state"(p_job_id uuid, p_patch jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."merge_provisioning_build_state"(p_job_id uuid, p_patch jsonb) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."messaging_funnel"(p_org_id uuid, p_campaign_id uuid, p_since timestamp with time zone) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."next_creative_number"(p_org uuid, p_scope text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."next_creative_number"(p_org uuid, p_scope text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."next_email_enrollment_job_page"(p_job_id uuid, p_after uuid, p_limit integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."next_email_enrollment_job_page"(p_job_id uuid, p_after uuid, p_limit integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."next_unused_idea"(p_autopilot_id uuid, p_blueprint_id uuid, p_tag_ids uuid[]) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."note_domain_probe_skip"(p_domain_id uuid, p_reason text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."note_domain_probe_skip"(p_domain_id uuid, p_reason text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."original_table_source_import"(p_organization_id uuid, p_list_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."original_table_source_import"(p_organization_id uuid, p_list_id uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."phishing_scan_candidates"(p_since timestamp with time zone, p_until timestamp with time zone, p_after_created timestamp with time zone, p_after_id uuid, p_organization_id uuid, p_limit integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."phishing_scan_candidates"(p_since timestamp with time zone, p_until timestamp with time zone, p_after_created timestamp with time zone, p_after_id uuid, p_organization_id uuid, p_limit integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."pick_warmup_partners"(p_sender_ids uuid[], p_cooldown_days integer, p_max_receives_per_day integer, p_seed_max_receives_per_day integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."pick_warmup_partners"(p_sender_ids uuid[], p_cooldown_days integer, p_max_receives_per_day integer, p_seed_max_receives_per_day integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."postshiba_cluster_send_counts"(p_org_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."postshiba_cluster_send_counts"(p_org_id uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."postshiba_rebalance_cluster"(p_team_id text, p_cluster_id text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."postshiba_rebalance_cluster"(p_team_id text, p_cluster_id text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."postshiba_rebalance_domain"(p_domain_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."postshiba_rebalance_domain"(p_domain_id uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."postshiba_rebalance_for_connection"(p_connection_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."postshiba_rebalance_for_connection"(p_connection_id uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."postshiba_rebalance_for_domain"(p_domain_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."postshiba_rebalance_for_domain"(p_domain_id uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."preview_campaign_start"(p_campaign_id uuid, p_contact_ids uuid[], p_list_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."preview_email_enrollment_counts"(p_org uuid, p_sequence_id uuid, p_ids uuid[], p_criteria_kept uuid[], p_gate_kept uuid[], p_content_ok uuid[], p_requires_content boolean, p_enforce_exclusivity boolean) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."preview_email_enrollment_counts"(p_org uuid, p_sequence_id uuid, p_ids uuid[], p_criteria_kept uuid[], p_gate_kept uuid[], p_content_ok uuid[], p_requires_content boolean, p_enforce_exclusivity boolean) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."promote_queued_email_enrollment_job"(p_sequence_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."promote_queued_email_enrollment_job"(p_sequence_id uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."public_signal_auto_enroll_custom_candidates"(p_org uuid, p_list_id uuid, p_signal_types text[], p_require_email boolean, p_criteria jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."public_signal_auto_enroll_custom_candidates"(p_org uuid, p_list_id uuid, p_signal_types text[], p_require_email boolean, p_criteria jsonb) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."public_signal_auto_enroll_preview"(p_org uuid, p_source text, p_signal_types text[], p_require_email boolean, p_criteria jsonb, p_list_id uuid, p_lookback_days integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."public_signal_auto_enroll_public_candidates"(p_org uuid, p_list_id uuid, p_signal_types text[], p_require_email boolean, p_criteria jsonb, p_lookback_days integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."public_signal_auto_enroll_public_candidates"(p_org uuid, p_list_id uuid, p_signal_types text[], p_require_email boolean, p_criteria jsonb, p_lookback_days integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."purge_email_enrollment_job_members"(p_job_id uuid, p_limit integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."purge_email_enrollment_job_members"(p_job_id uuid, p_limit integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."queue_linkedin_creative_scan"(p_org uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."queue_linkedin_creative_scan"(p_org uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."queue_table_source_refresh"(p_organization_id uuid, p_list_id uuid, p_created_by uuid, p_due_only boolean) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."queue_table_source_refresh"(p_organization_id uuid, p_list_id uuid, p_created_by uuid, p_due_only boolean) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."read_table_view_rows"(p_list_id uuid, p_search text, p_filters jsonb, p_sorts jsonb, p_after_id bigint, p_offset integer, p_limit integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."recompute_sending_domain_warmup_day"(p_domain_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."recompute_sending_domain_warmup_day"(p_domain_id uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."record_agent_cells"(p_run uuid, p_processed integer, p_found integer, p_not_found integer, p_errors integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."record_agent_cells"(p_run uuid, p_processed integer, p_found integer, p_not_found integer, p_errors integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."record_warmup_scheduler_day"(p_rows jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."record_warmup_scheduler_day"(p_rows jsonb) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."recycle_autopilot_pool"(p_autopilot_id uuid, p_include_failed boolean, p_min_idle interval) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."recycle_autopilot_pool"(p_autopilot_id uuid, p_include_failed boolean, p_min_idle interval) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."release_expired_agent_tasks"(p_org uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."release_expired_agent_tasks"(p_org uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."release_sequence_sender_org_leases"(p_worker_id text, p_org_ids uuid[]) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."release_sequence_sender_org_leases"(p_worker_id text, p_org_ids uuid[]) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."renew_sequence_sender_org_lease"(p_worker_id text, p_org_id uuid, p_lease_seconds integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."renew_sequence_sender_org_lease"(p_worker_id text, p_org_id uuid, p_lease_seconds integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."request_lead_list_channel_stats_refresh"(p_list_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."request_network_access"(p_company text, p_website text, p_use_case text, p_self_hosted boolean) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."research_refresh_candidates"(p_org uuid, p_limit integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."research_refresh_candidates"(p_org uuid, p_limit integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."reserve_calendar_youtube_media"(p_org uuid, p_uploader uuid, p_file_name text, p_byte_length bigint, p_content_type text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."reserve_calendar_youtube_media"(p_org uuid, p_uploader uuid, p_file_name text, p_byte_length bigint, p_content_type text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."resolve_campaign_entry_contact"(p_org uuid, p_account uuid, p_platform_id text, p_name text, p_profile_url text, p_job_title text, p_avatar text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."resolve_campaign_entry_contact"(p_org uuid, p_account uuid, p_platform_id text, p_name text, p_profile_url text, p_job_title text, p_avatar text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."resume_due_ooo_email_enrollments"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."resume_due_ooo_email_enrollments"() FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."review_network_access"(p_org_id uuid, p_decision text, p_note text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."route_table_action_rows"(p_organization_id uuid, p_source_list_id uuid, p_source_row_id bigint, p_column_id uuid, p_target_list_id uuid, p_mode text, p_target_key text, p_rows jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."route_table_action_rows"(p_organization_id uuid, p_source_list_id uuid, p_source_row_id bigint, p_column_id uuid, p_target_list_id uuid, p_mode text, p_target_key text, p_rows jsonb) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."run_public_signal_auto_enroll"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."run_public_signal_auto_enroll"() FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."sample_lock_contention_once"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."sample_lock_contention_once"() FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."save_managed_meta_ads_connection"(p_organization_id uuid, p_user_id uuid, p_app_id text, p_token_encrypted text, p_expires_at timestamp with time zone, p_external_user_id text, p_external_user_name text, p_scopes text[], p_accounts jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."save_managed_meta_ads_connection"(p_organization_id uuid, p_user_id uuid, p_app_id text, p_token_encrypted text, p_expires_at timestamp with time zone, p_external_user_id text, p_external_user_name text, p_scopes text[], p_accounts jsonb) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."save_managed_meta_page_connection"(p_organization_id uuid, p_user_id uuid, p_capability text, p_token_encrypted text, p_expires_at timestamp with time zone) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."save_managed_meta_page_connection"(p_organization_id uuid, p_user_id uuid, p_capability text, p_token_encrypted text, p_expires_at timestamp with time zone) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."save_meta_discover_ads"(p_org uuid, p_ads jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."save_meta_discover_ads"(p_org uuid, p_ads jsonb) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."seed_yc_identity_only_observation"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."seed_yc_identity_only_observation"() FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."set_direct_youtube_pilot"(p_organization_id uuid, p_client_id text, p_client_secret text, p_return_origin text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."set_direct_youtube_pilot"(p_organization_id uuid, p_client_id text, p_client_secret text, p_return_origin text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."set_inbox_keyword_exclusions"(p_org_id uuid, p_keywords text[]) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."set_list_cell"(p_list_id uuid, p_row_id bigint, p_key text, p_value jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."set_list_rows_contact"(p_list_id uuid, p_pairs jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."set_list_rows_contact"(p_list_id uuid, p_pairs jsonb) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."set_sending_domain_paused"(p_domain_id uuid, p_paused boolean, p_reason text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."set_table_source_refresh"(p_organization_id uuid, p_list_id uuid, p_schedule text, p_mode text, p_identity_field text, p_max_rows integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."set_table_source_refresh"(p_organization_id uuid, p_list_id uuid, p_schedule text, p_mode text, p_identity_field text, p_max_rows integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."settle_direct_youtube_first_comment"(p_queue_id uuid, p_lease_token uuid, p_state text, p_comment_id text, p_message text, p_due_at timestamp with time zone) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."settle_direct_youtube_first_comment"(p_queue_id uuid, p_lease_token uuid, p_state text, p_comment_id text, p_message text, p_due_at timestamp with time zone) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."settle_direct_youtube_transfer"(p_queue_id uuid, p_lease_token uuid, p_state text, p_bytes_sent bigint, p_total_bytes bigint, p_video_id text, p_error text, p_next_attempt_at timestamp with time zone) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."settle_direct_youtube_transfer"(p_queue_id uuid, p_lease_token uuid, p_state text, p_bytes_sent bigint, p_total_bytes bigint, p_video_id text, p_error text, p_next_attempt_at timestamp with time zone) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."sign_phish_card"(p_body text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."sign_phish_card"(p_body text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."signal_activity_to_table"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."signal_activity_to_table"() FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."signal_engine_health_snapshot"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."signal_engine_health_snapshot"() FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."signal_firmographic_candidates"(p_org uuid, p_sources text[], p_recheck_days integer, p_limit integer, p_include_domain_only boolean) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."signal_known_engagements"(p_subscription_id uuid, p_evidence text[]) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."signal_known_engagements"(p_subscription_id uuid, p_evidence text[]) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."smart_list_contact_page"(p_list_id uuid, p_page integer, p_page_size integer, p_sort text, p_direction text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."smart_list_eligible_contact_ids"(p_list_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."smart_list_eligible_contacts_for_criteria"(p_org_id uuid, p_criteria jsonb, p_candidate_ids uuid[]) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."smart_list_eligible_contacts_for_criteria_internal"(p_org_id uuid, p_criteria jsonb, p_candidate_ids uuid[]) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."smart_list_eligible_contacts_for_criteria_internal"(p_org_id uuid, p_criteria jsonb, p_candidate_ids uuid[]) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."smart_list_eligible_contacts_for_flat_criteria"(p_org_id uuid, p_criteria jsonb, p_candidate_ids uuid[]) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."smart_list_eligible_contacts_for_flat_criteria"(p_org_id uuid, p_criteria jsonb, p_candidate_ids uuid[]) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."smart_list_eligible_contacts_for_flat_criteria_legacy"(p_org_id uuid, p_criteria jsonb, p_candidate_ids uuid[]) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."smart_list_preview_count"(p_org_id uuid, p_criteria jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."smart_segment_contact_page"(p_org_id uuid, p_list_id uuid, p_criteria jsonb, p_view_criteria jsonb, p_search text, p_page integer, p_page_size integer, p_sort text, p_direction text, p_ids_only boolean) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."smart_segment_criteria_to_sql"(p_criteria jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."smart_segment_criteria_to_sql"(p_criteria jsonb) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."smart_segment_flat_criteria_to_sql"(p_criteria jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."smart_segment_flat_criteria_to_sql"(p_criteria jsonb) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."smart_segment_group_to_sql"(p_group jsonb, p_depth integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."smart_segment_rule_to_sql"(p_rule jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."snapshot_email_enrollment_job_step"(p_job_id uuid, p_limit integer) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."snapshot_email_enrollment_job_step"(p_job_id uuid, p_limit integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."start_campaign_for_people"(p_campaign_id uuid, p_contact_ids uuid[], p_list_id uuid, p_follow boolean) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."start_http_table_import"(p_organization_id uuid, p_created_by uuid, p_name text, p_origin text, p_config jsonb, p_max_rows integer, p_fields text[]) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."start_http_table_import"(p_organization_id uuid, p_created_by uuid, p_name text, p_origin text, p_config jsonb, p_max_rows integer, p_fields text[]) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."sync_library_signal_table"(p_table uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."sync_library_signal_table"(p_table uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."sync_library_signal_tables"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."sync_library_signal_tables"() FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."table_http_identity_hash"(p_value jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."table_http_identity_hash"(p_value jsonb) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."table_outreach_destination"(p_org uuid, p_list uuid, p_kind text, p_id uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."table_outreach_destination"(p_org uuid, p_list uuid, p_kind text, p_id uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."table_outreach_rows"(p_org uuid, p_list uuid, p_column uuid, p_cursor bigint, p_max bigint, p_limit integer, p_scope text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."table_outreach_rows"(p_org uuid, p_list uuid, p_column uuid, p_cursor bigint, p_max bigint, p_limit integer, p_scope text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."table_outreach_where"(p_kind text, p_mapping jsonb, p_filters jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."table_outreach_where"(p_kind text, p_mapping jsonb, p_filters jsonb) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."table_refresh_interval"(p_schedule text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."table_refresh_interval"(p_schedule text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."table_workflow_action"(p_organization_id uuid, p_list_id uuid, p_action text, p_args jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."update_library_signal_table"(p_table uuid, p_patch jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."update_signal_agent_table"(p_table uuid, p_patch jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."upsert_signal_people"(p_subscription_id uuid, p_rows jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."upsert_signal_people"(p_subscription_id uuid, p_rows jsonb) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."users_guard_caller_is_super_admin"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."users_guard_can_use_org"(p_user uuid, p_org uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."validate_api_token"(p_token_hash text) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."validate_api_token"(p_token_hash text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."warmup_scheduler_alert_state"(p_mailbox_ids uuid[]) FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."warmup_scheduler_alert_state"(p_mailbox_ids uuid[]) FROM authenticated;
REVOKE EXECUTE ON FUNCTION "public"."zz_cleanup_load_test"() FROM anon;
REVOKE EXECUTE ON FUNCTION "public"."zz_cleanup_load_test"() FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."aca_activation_events" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."aca_activation_events" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."ats_boards" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."ats_boards" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."ats_job_snapshots" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."ats_job_snapshots" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."blocked_sending_domains" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."blocked_sending_domains" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."calendar_youtube_media" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."calendar_youtube_media" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."calendar_youtube_media_limits" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."calendar_youtube_media_limits" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."campaign_trigger_apify_sources" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."campaign_trigger_apify_sources" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."campaign_trigger_test_receipts" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."campaign_trigger_test_receipts" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."company_identities" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."company_identities" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."company_investor_lookups" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."company_investor_lookups" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."company_investors" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."company_investors" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."crm_deal_stage_history" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."crm_deals" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."cyber_lead_scan_queue" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."direct_meta_post_preparations" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."direct_meta_post_preparations" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."direct_publishing_accounts" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."direct_publishing_accounts" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."direct_publishing_attempts" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."direct_publishing_attempts" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."direct_publishing_oauth_states" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."direct_publishing_oauth_states" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."direct_youtube_first_comments" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."direct_youtube_first_comments" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."direct_youtube_transfers" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."direct_youtube_transfers" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."gtm_campaign_plans" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."gtm_campaign_plans" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."import_queue_settings" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."import_queue_settings" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."linkedin_creative_findings" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."linkedin_creative_findings" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."linkedin_creative_scan_settings" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."linkedin_creative_scan_settings" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."linkedin_lead_magnet_public_backfill" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."linkedin_lead_magnet_public_backfill" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."meta_ads_oauth_states" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."meta_ads_oauth_states" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."meta_lead_import_receipts" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."meta_lead_import_receipts" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."meta_page_connections" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."meta_page_connections" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."phishing_scan_state" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."phishing_scan_state" FROM authenticated;
REVOKE DELETE, INSERT, UPDATE ON TABLE "public"."plusvibe_campaign_links" FROM anon;
REVOKE DELETE, INSERT, UPDATE ON TABLE "public"."plusvibe_campaign_links" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."plusvibe_webhook_events" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."plusvibe_webhook_events" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."postshiba_connection_clusters" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."postshiba_connection_clusters" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."postshiba_connections" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."postshiba_connections" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."public_signal_eligible_people" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."public_signal_eligible_people" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."public_signal_eligible_people_cache" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."public_signal_eligible_people_cache" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."public_signal_visible_people" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."public_signal_visible_people" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."sendable_sending_domains" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."sendable_sending_domains" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."signal_company_lookup_cache" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."signal_company_lookup_cache" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."signal_engine_runs" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."signal_engine_runs" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."signal_events" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."signal_events" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."signal_observations" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."signal_observations" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."signal_sources" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."signal_sources" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."table_configuration_versions" FROM anon;
REVOKE DELETE, REFERENCES, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."table_configuration_versions" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."table_dedupe_rules" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."table_dependency_reruns" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."table_dependency_reruns" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."table_http_attempts" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."table_http_attempts" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."table_http_credentials" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."table_http_credentials" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."table_http_import_states" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."table_http_import_states" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."table_http_refresh_identities" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."table_http_refresh_identities" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."table_saved_views" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."table_source_refreshes" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."table_source_refreshes" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."table_waterfall_presets" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."table_waterfall_presets" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."table_webhooks" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."table_webhooks" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."table_workflow_presets" FROM anon;
REVOKE DELETE, REFERENCES, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."table_workflow_presets" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."vc_firms" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."vc_firms" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."vc_people" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."vc_people" FROM authenticated;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."vc_portfolio_companies" FROM anon;
REVOKE DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."vc_portfolio_companies" FROM authenticated;
GRANT SELECT("id") ON TABLE "public"."postshiba_connection_clusters" TO "authenticated";
GRANT SELECT("connection_id") ON TABLE "public"."postshiba_connection_clusters" TO "authenticated";
GRANT SELECT("organization_id") ON TABLE "public"."postshiba_connection_clusters" TO "authenticated";
GRANT SELECT("cluster_id") ON TABLE "public"."postshiba_connection_clusters" TO "authenticated";
GRANT SELECT("cluster_name") ON TABLE "public"."postshiba_connection_clusters" TO "authenticated";
GRANT SELECT("cluster_plan") ON TABLE "public"."postshiba_connection_clusters" TO "authenticated";
GRANT SELECT("cluster_classification") ON TABLE "public"."postshiba_connection_clusters" TO "authenticated";
GRANT SELECT("emails_per_day") ON TABLE "public"."postshiba_connection_clusters" TO "authenticated";
GRANT SELECT("emails_per_hour") ON TABLE "public"."postshiba_connection_clusters" TO "authenticated";
GRANT SELECT("smtp_endpoint") ON TABLE "public"."postshiba_connection_clusters" TO "authenticated";
GRANT SELECT("smtp_username") ON TABLE "public"."postshiba_connection_clusters" TO "authenticated";
GRANT SELECT("status") ON TABLE "public"."postshiba_connection_clusters" TO "authenticated";
GRANT SELECT("created_at") ON TABLE "public"."postshiba_connection_clusters" TO "authenticated";
GRANT SELECT("updated_at") ON TABLE "public"."postshiba_connection_clusters" TO "authenticated";

RESET check_function_bodies;
RESET search_path;
NOTIFY pgrst, 'reload schema';
