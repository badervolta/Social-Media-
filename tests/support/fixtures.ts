// Sample inbox used by the browser tests. Times are relative to NOW (2 p.m. Atlantic, 8 Dec 2026),
// so the daily digest (1 p.m. by default) covers everything since 1 p.m. on 7 Dec.
import type { Tables } from './backend';

export const NOW = Date.parse('2026-12-08T18:00:00Z');
const ago = (h: number) => new Date(NOW - h * 3600e3).toISOString();

export const MATT = { id: '00000000-0000-4000-8000-000000000001', email: 'matt@voltaeffect.com' };
export const BADER = { id: '00000000-0000-4000-8000-000000000002', email: 'bader@voltaeffect.com' };
export const AMY = { id: '00000000-0000-4000-8000-000000000003', email: 'amy@voltaeffect.com' };

const ABUSE = [{ key: 'abuse', label: 'Abusive or insulting language', match: 'scam' }];
const PII = [{ key: 'pii', label: 'Personal information posted publicly', match: '902-555-1234' }];

type Item = Record<string, any>;
const item = (id: string, f: Item): Item => ({
  id, external_id: 'ext_' + id, sender_meta: null, context: 'On post: “Pitch night is back”', status: 'new',
  moderation: null, flags: [], is_demo: false, permalink: null, reason: 'Reason for ' + id, match: '', ...f,
});

export function items(): Item[] {
  return [
    item('media', { platform: 'facebook', type: 'Comment', sender: 'Sarah Chen', content: "I'm a reporter at the Herald. Could we do an interview today?",
      received_at: ago(0.5), priority: 'urgent', rule: 'media', intent: 'media', match: 'reporter', reason: 'Media request: mentions “reporter”.' }),
    item('billing', { platform: 'instagram', type: 'Comment', sender: '@mike_r', content: 'I was charged twice for the workshop, email me at mike@example.com',
      received_at: ago(2), priority: 'urgent', rule: 'billing', intent: 'billing', match: 'charged twice' }),
    item('abuse', { platform: 'facebook', type: 'Comment', sender: 'Troll Account', content: 'This is a scam, you idiots',
      received_at: ago(1), priority: 'urgent', rule: 'moderation', intent: 'none', flags: ABUSE, moderation: 'pending', match: 'scam',
      reason: 'Possible inappropriate content: abusive or insulting language.' }),
    item('pii', { platform: 'instagram', type: 'Comment', sender: 'Jane Doe', content: 'Happy to volunteer! Call me at 902-555-1234',
      received_at: ago(3), priority: 'urgent', rule: 'moderation', intent: 'pii', flags: PII, moderation: 'pending', match: '902-555-1234' }),
    item('access', { platform: 'linkedin', type: 'Comment', sender: 'LinkedIn member', sender_meta: 'LinkedIn · names need extra LinkedIn approval',
      content: 'Is the venue wheelchair accessible?', received_at: ago(5), priority: 'needs', rule: 'access', intent: 'access', status: 'followup', match: 'wheelchair' }),
    item('event', { platform: 'facebook', type: 'Comment', permalink: 'https://www.facebook.com/1807496714173033/posts/1757442845845087?comment_id=1', sender: 'Tom Baker', content: 'Will the pitch night be recorded? See https://bit-example.com/x',
      received_at: ago(20), priority: 'needs', rule: 'event', intent: 'event', match: 'pitch night' }),
    item('question', { platform: 'instagram', type: 'Comment', sender: '@curious_cat', content: 'What time do doors open?',
      received_at: ago(6), priority: 'needs', rule: 'question', intent: 'question', status: 'reviewed' }),
    item('partner', { platform: 'linkedin', type: 'Comment', sender: 'LinkedIn organization', content: "We'd love to sponsor your next event",
      received_at: ago(8), priority: 'needs', rule: 'partner', intent: 'partner', match: 'sponsor' }),
    item('xss', { platform: 'facebook', type: 'Comment', permalink: 'javascript:window.__xss=3', sender: '<img src=x onerror="window.__xss=1">', content: '<script>window.__xss=2</script> hello?',
      received_at: ago(7), priority: 'needs', rule: 'question', intent: 'question' }),
    item('thanks', { platform: 'linkedin', type: 'Comment', sender: 'Priya Patel', content: 'Congrats to the whole team, amazing work!',
      received_at: ago(4), priority: 'info', rule: 'positive', intent: 'thanks', match: 'Congrats' }),
    item('tag', { platform: 'instagram', type: 'Tag', sender: '@startup_hub', content: 'At the Volta event tonight',
      received_at: ago(26), priority: 'info', rule: 'share', intent: 'thanks', context: 'Tagged @voltaeffect in a post' }),
    item('old', { platform: 'facebook', type: 'Mention', sender: 'Old News', content: 'Volta was named a top accelerator',
      received_at: ago(240), priority: 'info', rule: 'positive', intent: 'thanks', status: 'reviewed' }),
  ];
}

export function tables(opts: { role?: 'admin' | 'member'; connected?: boolean; empty?: boolean; uninvited?: boolean } = {}): Tables {
  const connected = opts.connected ?? true;
  return {
    streamline_interactions: opts.empty ? [] : items(),
    streamline_reply_drafts: opts.empty ? [] : [
      { interaction_id: 'partner', body: 'Hi there, thanks! Send us your email.', state: 'approved', variant: 1, approved_by: BADER.id, approved_at: ago(1), updated_by: BADER.id },
    ],
    streamline_activity_log: opts.empty ? [] : [
      { id: 1, interaction_id: 'access', actor: BADER.id, actor_email: BADER.email, action: 'Marked for follow-up', at: ago(4) },
    ],
    streamline_connected_accounts: [
      { platform: 'facebook', status: connected ? 'connected' : 'not_connected', account_name: 'Volta', connected_by_email: connected ? MATT.email : null },
      { platform: 'instagram', status: connected ? 'needs_reconnect' : 'not_connected', account_name: '@voltaeffect' },
      { platform: 'linkedin', status: connected ? 'error' : 'not_connected', last_error: 'LinkedIn request failed (HTTP 500)' },
    ],
    streamline_team_members: [
      { user_id: MATT.id, email: MATT.email, role: 'admin' },
      { user_id: BADER.id, email: BADER.email, role: 'admin' },
      ...(opts.role === 'member' && !opts.uninvited ? [{ user_id: AMY.id, email: AMY.email, role: 'member' }] : []),
    ],
    streamline_app_settings: [{ id: 1, digest_hour: 13, digest_minute: 0, updated_by: null, updated_by_email: null }],
    streamline_digests: [],
  };
}
