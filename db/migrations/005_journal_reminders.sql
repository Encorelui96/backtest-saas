-- Trading journal, step 6: the Monday e-mail of the journal (on by default, off in Mon compte), the week it
-- last left for, and the point to improve the trader chose in the weekly review, with its week.
ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS journal_emails boolean NOT NULL DEFAULT true;
ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS journal_weekly_sent text;
ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS journal_focus text;
ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS journal_focus_week text;
