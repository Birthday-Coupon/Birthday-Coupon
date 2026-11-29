-- =============================================================================
-- Birthday Gift IL - Staff notification on a new user report
-- A report is only actionable if staff learns about it. The admin moderation
-- tab exists since 0017, but nothing told anyone that a report had arrived, so
-- a harassment report could sit unread indefinitely. This trigger inserts one
-- in-app notification per staff member (admin / content_manager). The existing
-- notifications badge in the navbar picks it up through Realtime.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.notify_staff_on_new_report()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_category TEXT;
  v_reporter TEXT;
BEGIN
  v_category := CASE NEW.category
    WHEN 'agreement_breach'  THEN 'הפרת הסכם'
    WHEN 'fraud'             THEN 'חשד להונאה'
    WHEN 'harassment'        THEN 'הטרדה'
    WHEN 'offensive_content' THEN 'תוכן פוגעני'
    ELSE 'אחר'
  END;

  SELECT COALESCE(u.display_name, 'משתמש/ת') INTO v_reporter
  FROM public.users u
  WHERE u.id = NEW.reporter_id;

  INSERT INTO public.notifications (user_id, type, title, body, link)
  SELECT
    r.user_id,
    'report_created',
    'דיווח חדש ממתין לטיפול: ' || v_category,
    COALESCE(v_reporter, 'משתמש/ת') || ' דיווח/ה: ' || left(NEW.description, 400),
    '/admin/'
  FROM public.user_roles r
  WHERE r.role IN ('admin', 'content_manager');

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_staff_on_new_report ON public.reports;
CREATE TRIGGER trg_notify_staff_on_new_report
  AFTER INSERT ON public.reports
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_staff_on_new_report();
