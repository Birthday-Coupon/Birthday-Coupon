-- Moderation of reported users/messages is a staff task, but the original
-- policies only admitted `admin`. The admin UI treats admin and content_manager
-- as staff, so a content manager opened the moderation tab and saw nothing.
-- Recreate both policies against public.is_staff, which covers both roles.

DROP POLICY IF EXISTS "reports_reporter_or_admin" ON public.reports;
DROP POLICY IF EXISTS "reports_admin_update" ON public.reports;

CREATE POLICY "reports_reporter_or_staff" ON public.reports
  FOR SELECT USING (reporter_id = auth.uid() OR public.is_staff(auth.uid()));

CREATE POLICY "reports_staff_update" ON public.reports
  FOR UPDATE USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
