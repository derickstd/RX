# Rx
Run on Windows: install Node.js LTS from nodejs.org, open PowerShell in this folder:
    npm install
    npm run dev        (opens on http://localhost:5173)
    npm test           (runs the wallet rules tests)
Production: create a free Supabase project, run supabase/schema.sql, then run the numbered SQL migrations in order. Run supabase/011_provider_photos.sql after 008_providers.sql to enable provider image uploads. Run supabase/012_wallet_profile_guard.sql after 011 to allow wallet RPCs through profile protection, and run supabase/012_payroll.sql before 013_workspaces.sql to create payroll tables used by workspace policies. Run supabase/013_listing_views.sql after 012 to record property detail views. Copy .env.example to .env and fill the keys.
Run supabase/016_multiple_listing_photos.sql after 015_engagement_autopay_safety.sql to enable multiple property and service photos.
Run supabase/017_wallet_addresses.sql after 016_multiple_listing_photos.sql to assign wallet addresses and enable address-based credit transfers.
Run supabase/018_internal_voice_calls.sql after 017_wallet_addresses.sql to enable in-app voice calls. Both users must have Rx accounts and allow microphone access.
Voice calls use browser WebRTC audio with Supabase signaling; use HTTPS in production. A public STUN service helps connect users across networks, and a TURN server may be needed on restrictive networks.
Run supabase/019_referrals.sql after 018_internal_voice_calls.sql to enable invitation links and the 3-credit reward for each referred account after email or phone verification.
Run supabase/020_admin_controls.sql after 019_referrals.sql to enable administrator role permissions, workspace oversight, moderation, support tools, and wallet controls.
Run supabase/021_in_app_messaging.sql after 020_admin_controls.sql to enable private, real-time messaging for listing enquiries, services, linked tenants, and workspace staff. It enables Realtime changes for the messages table in the Supabase Realtime publication.
Run supabase/022_listing_service_reactions.sql after 021_in_app_messaging.sql to enable persistent likes and dislikes for approved properties and services. Each account can have one reaction per item; selecting the active reaction removes it, while selecting the other switches reactions.
Run supabase/023_service_showroom.sql after 022_listing_service_reactions.sql to enable the Services Showroom, provider-uploaded short videos, district-matched service ratings, and the admin-configurable reel length.
Run supabase/024_showroom_interactions.sql after 023_service_showroom.sql to let any active account with a district post a reel and to enable district-scoped likes, dislikes, comments, and creator chat.
Device district lookup uses bundled Uganda administrative level 2 boundaries (135 districts, 2020 vintage) from the Uganda Bureau of Statistics via OCHA's Humanitarian Data Exchange. The boundary dataset is licensed CC BY-IGO 3.0; source: https://data.humdata.org/dataset/cod-ab-uga. Location matching runs on the device; precise coordinates are neither sent to a geocoder nor saved. Users can edit the detected district, especially where newer districts or locality names are needed.
Wallet statements: open Wallet, choose a From/To period under Activity, prepare the statement, then print it. Statements include the full credit ledger for that period rather than only the 50 recent transactions shown on screen.
Admin setup: sign up through the app with your account email, then run this in Supabase SQL Editor with your email substituted. This must only be done by the project owner; never add an admin option to public sign-up.
    do $$
    declare target_id uuid;
    begin
      select id into target_id from auth.users where lower(email) = lower('YOU@example.com') limit 1;
      if target_id is null then raise exception 'Create an account with this email first'; end if;
      perform set_config('rx.system', '1', true);
      update public.profiles set role = 'admin', status = 'active' where id = target_id;
    end $$;
Android/iOS later: npm i @capacitor/core @capacitor/cli, then npx cap add android.
