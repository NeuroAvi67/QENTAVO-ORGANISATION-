import { createClient } from 'npm:@supabase/supabase-js@2';
import { getCorsHeaders, isOriginAllowed, jsonResponse } from '../_shared/cors.ts';

function validatePassword(pwd: unknown): string | null {
  if (typeof pwd !== 'string' || pwd.length < 12) {
    return 'Password must be at least 12 characters long.';
  }
  if (pwd.length > 128) {
    return 'Password cannot exceed 128 characters.';
  }
  if (/^CHANGE_ME_/i.test(pwd)) {
    return 'Placeholder passwords are prohibited.';
  }
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    if (!isOriginAllowed(req)) {
      return new Response('Origin not allowed', { status: 403, headers: getCorsHeaders(req) });
    }
    return new Response('ok', { headers: getCorsHeaders(req) });
  }

  if (!isOriginAllowed(req)) {
    return jsonResponse(req, 403, { error: 'Origin is not permitted by CORS policy.' });
  }

  if (req.method !== 'POST') {
    return jsonResponse(req, 405, { error: 'Method not allowed.' });
  }

  try {

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonResponse(req, 500, { error: 'Server environment is incomplete.' });
  }

  const authHeader = req.headers.get('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return jsonResponse(req, 401, { error: 'Authentication required.' });
  }
  const jwt = authHeader.slice(7).trim();

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: userRes, error: userErr } = await adminClient.auth.getUser(jwt);
  if (userErr || !userRes.user) {
    return jsonResponse(req, 401, { error: 'Invalid or expired session.' });
  }

  const { data: actorProfile, error: profErr } = await adminClient
    .from('profiles')
    .select('id, account_id, username, display_name, role, status')
    .eq('id', userRes.user.id)
    .single();

  if (profErr || !actorProfile || actorProfile.status !== 'active') {
    return jsonResponse(req, 403, { error: 'Account is inactive or unavailable.' });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonResponse(req, 400, { error: 'Invalid JSON payload.' });
  }

  const action = typeof body.action === 'string' ? body.action : '';

  // Self-service password change (requires verifying current password first)
  if (action === 'change_own_password') {
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = body.newPassword;
    if (!currentPassword) {
      return jsonResponse(req, 400, { error: 'Current password is required.' });
    }
    const pwdErr = validatePassword(newPassword);
    if (pwdErr) {
      return jsonResponse(req, 400, { error: pwdErr });
    }

    const authEmail = userRes.user.email;
    if (!authEmail) {
      return jsonResponse(req, 400, { error: 'Account credential verification failed.' });
    }

    const verifyClient = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { error: checkErr } = await verifyClient.auth.signInWithPassword({
      email: authEmail,
      password: currentPassword,
    });
    if (checkErr) {
      return jsonResponse(req, 403, { error: 'Current password is incorrect.' });
    }

    const { error: updateErr } = await adminClient.auth.admin.updateUserById(actorProfile.id, {
      password: newPassword as string,
    });
    if (updateErr) {
      return jsonResponse(req, 400, { error: 'Unable to update password.' });
    }

    await adminClient.from('activity_logs').insert({
      actor_id: actorProfile.id,
      action: 'PASSWORD_CHANGED',
      entity_type: 'auth',
      entity_id: actorProfile.id,
      metadata: { account_id: actorProfile.account_id },
    });

    return jsonResponse(req, 200, { ok: true });
  }

  // All remaining operations require internal administrative permission
  if (actorProfile.role !== 'admin') {
    return jsonResponse(req, 403, { error: 'Insufficient permissions for this operation.' });
  }

  if (action === 'reset_password') {
    const targetId = typeof body.targetId === 'string' ? body.targetId : '';
    const newPassword = body.newPassword;
    const pwdErr = validatePassword(newPassword);
    if (pwdErr) {
      return jsonResponse(req, 400, { error: pwdErr });
    }

    const { data: targetProfile } = await adminClient
      .from('profiles')
      .select('id, account_id, username')
      .eq('id', targetId)
      .single();

    if (!targetProfile) {
      return jsonResponse(req, 404, { error: 'Target account not found.' });
    }

    const { error: resetErr } = await adminClient.auth.admin.updateUserById(targetProfile.id, {
      password: newPassword as string,
    });
    if (resetErr) {
      return jsonResponse(req, 400, { error: 'Unable to reset account password.' });
    }

    await adminClient.from('activity_logs').insert({
      actor_id: actorProfile.id,
      action: 'ADMIN_PASSWORD_RESET',
      entity_type: 'profile',
      entity_id: targetProfile.id,
      metadata: { target_account: targetProfile.account_id },
    });

    return jsonResponse(req, 200, { ok: true });
  }

  if (action === 'set_member_status') {
    const targetId = typeof body.targetId === 'string' ? body.targetId : '';
    const nextStatus =
      body.status === 'active' || body.status === 'inactive' || body.status === 'disabled'
        ? body.status
        : null;

    if (!nextStatus) {
      return jsonResponse(req, 400, { error: 'Invalid status value.' });
    }
    if (targetId === actorProfile.id && nextStatus !== 'active') {
      return jsonResponse(req, 400, { error: 'Primary administrative account cannot be deactivated.' });
    }

    const { data: targetProfile } = await adminClient
      .from('profiles')
      .select('id, account_id')
      .eq('id', targetId)
      .single();

    if (!targetProfile) {
      return jsonResponse(req, 404, { error: 'Target account not found.' });
    }

    const { error: banErr } = await adminClient.auth.admin.updateUserById(targetId, {
      ban_duration: nextStatus === 'active' ? 'none' : '876000h',
    });
    if (banErr) {
      return jsonResponse(req, 400, { error: 'Unable to update authentication status.' });
    }

    const { error: statusErr } = await adminClient
      .from('profiles')
      .update({ status: nextStatus })
      .eq('id', targetId);

    if (statusErr) {
      return jsonResponse(req, 400, { error: 'Unable to update profile status.' });
    }

    await adminClient.from('activity_logs').insert({
      actor_id: actorProfile.id,
      action: nextStatus === 'active' ? 'MEMBER_ACTIVATED' : 'MEMBER_DISABLED',
      entity_type: 'profile',
      entity_id: targetId,
      metadata: { account_id: targetProfile.account_id, status: nextStatus },
    });

    return jsonResponse(req, 200, { ok: true, status: nextStatus });
  }

  if (action === 'update_member_profile') {
    const targetId = typeof body.targetId === 'string' ? body.targetId : '';
    const displayName =
      typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 80) : undefined;
    const responsibilities = Array.isArray(body.responsibilities)
      ? body.responsibilities
          .filter((item): item is string => typeof item === 'string')
          .map((item) => item.trim().slice(0, 140))
          .filter(Boolean)
          .slice(0, 12)
      : undefined;

    const patch: Record<string, unknown> = {};
    if (displayName && displayName.length >= 2) patch.display_name = displayName;
    if (responsibilities) patch.responsibilities = responsibilities;

    if (Object.keys(patch).length === 0) {
      return jsonResponse(req, 400, { error: 'No valid profile changes supplied.' });
    }

    const { data: updated, error: updErr } = await adminClient
      .from('profiles')
      .update(patch)
      .eq('id', targetId)
      .select('id, account_id, username, display_name, status, avatar_url, responsibilities, created_at, updated_at')
      .single();

    if (updErr || !updated) {
      return jsonResponse(req, 400, { error: 'Unable to update profile.' });
    }

    await adminClient.from('activity_logs').insert({
      actor_id: actorProfile.id,
      action: 'PROFILE_UPDATED',
      entity_type: 'profile',
      entity_id: targetId,
      metadata: { account_id: updated.account_id },
    });

    return jsonResponse(req, 200, { profile: updated });
  }

  if (action === 'export_backup') {
    const [profilesRes, projectsRes, tasksRes, reportsRes, announcementsRes, ideasRes, logsRes, settingsRes] =
      await Promise.all([
        adminClient
          .from('profiles')
          .select('id, account_id, username, display_name, status, avatar_url, responsibilities, created_at, updated_at')
          .order('account_id', { ascending: true }),
        adminClient.from('projects').select('*').order('created_at', { ascending: false }),
        adminClient.from('tasks').select('*').order('created_at', { ascending: false }),
        adminClient.from('daily_reports').select('*').order('report_date', { ascending: false }),
        adminClient.from('announcements').select('*').order('created_at', { ascending: false }),
        adminClient.from('ideas').select('*').order('created_at', { ascending: false }),
        adminClient.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(1000),
        adminClient.from('org_settings').select('*').eq('id', 1).single(),
      ]);

    const errors = [
      profilesRes.error,
      projectsRes.error,
      tasksRes.error,
      reportsRes.error,
      announcementsRes.error,
      ideasRes.error,
      logsRes.error,
    ].filter(Boolean);

    if (errors.length > 0) {
      return jsonResponse(req, 500, { error: 'Backup generation failed while reading database tables.' });
    }

    const exportedAt = new Date().toISOString();
    const counts = {
      profiles: profilesRes.data?.length || 0,
      projects: projectsRes.data?.length || 0,
      tasks: tasksRes.data?.length || 0,
      daily_reports: reportsRes.data?.length || 0,
      announcements: announcementsRes.data?.length || 0,
      ideas: ideasRes.data?.length || 0,
      activity_logs: logsRes.data?.length || 0,
    };

    await adminClient.from('activity_logs').insert({
      actor_id: actorProfile.id,
      action: 'BACKUP_EXPORTED',
      entity_type: 'organisation',
      entity_id: 'backup',
      metadata: counts,
    });

    return jsonResponse(req, 200, {
      exportedAt,
      verified: true,
      counts,
      settings: settingsRes.data || null,
      profiles: profilesRes.data || [],
      projects: projectsRes.data || [],
      tasks: tasksRes.data || [],
      daily_reports: reportsRes.data || [],
      announcements: announcementsRes.data || [],
      ideas: ideasRes.data || [],
      activity_logs: logsRes.data || [],
    });
  }

  return jsonResponse(req, 400, { error: 'Unsupported administrative action.' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error.';
    return jsonResponse(req, 500, { error: message });
  }
});
