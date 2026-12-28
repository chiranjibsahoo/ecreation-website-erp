import { NextRequest, NextResponse } from 'next/server';
import {
  isSupabaseConfigured,
  createAdminSupabaseClient,
  isAdminRequest
} from '@/lib/supabase/server';
import {
  getStoredChatSessions,
  upsertStoredChatSession,
  StoredChatSession
} from '@/lib/data/localStore';

// GET /api/chat-logs - Retrieve all Ecreation AI Assistant chat sessions (admin only when Supabase is connected)
export async function GET() {
  try {
    if (!(await isAdminRequest())) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (isSupabaseConfigured()) {
      try {
        const supabase = createAdminSupabaseClient();
        const { data, error } = await supabase
          .from('chat_sessions')
          .select('*')
          .order('updated_at', { ascending: false });

        if (!error && data) {
          const mapped: StoredChatSession[] = data.map((row: Record<string, unknown>) => ({
            sessionId: String(row.session_id || row.id),
            visitorName: String(row.visitor_name || 'Visitor'),
            visitorEmail: String(row.visitor_email || ''),
            visitorPhone: String(row.visitor_phone || ''),
            serviceInterested: String(row.service_interested || 'General Inquiry'),
            leadCaptured: Boolean(row.lead_captured),
            leadId: row.lead_id ? String(row.lead_id) : undefined,
            messages: Array.isArray(row.messages) ? row.messages : [],
            startedAt: String(row.started_at || row.created_at || new Date().toISOString()),
            updatedAt: String(row.updated_at || new Date().toISOString())
          }));
          return NextResponse.json({ success: true, sessions: mapped });
        }
      } catch (dbErr) {
        console.error('[Supabase Chat Sessions GET Fallback]', dbErr);
      }
    }

    const sessions = getStoredChatSessions();
    return NextResponse.json({ success: true, sessions });
  } catch (err: unknown) {
    console.error('[Get Chat Logs API Error]', err);
    return NextResponse.json({ error: 'Failed to load chat logs' }, { status: 500 });
  }
}

// POST /api/chat-logs - Save or update an Ecreation AI Assistant chat session
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      sessionId,
      visitorName,
      visitorEmail,
      visitorPhone,
      serviceInterested,
      leadCaptured,
      leadId,
      messages,
      startedAt
    } = body;

    if (!sessionId || !Array.isArray(messages) || String(sessionId).length > 80 || messages.length > 50) {
      return NextResponse.json(
        { error: 'Valid sessionId and bounded messages array are required.' },
        { status: 400 }
      );
    }

    const sanitizedMessages = messages.slice(-40).map((m: Record<string, unknown>, idx: number) => ({
      id: String(m?.id || `m-${idx}`).slice(0, 60),
      sender: (m?.sender === 'bot' ? 'bot' : 'user') as 'bot' | 'user',
      text: typeof m?.text === 'string' ? m.text.slice(0, 1200) : String(m?.text || '').slice(0, 1200),
      time: String(m?.time || '').slice(0, 40)
    }));

    const sessionRecord: StoredChatSession = {
      sessionId: String(sessionId).slice(0, 80),
      visitorName: String(visitorName || 'Website Visitor').slice(0, 80),
      visitorEmail: String(visitorEmail || '').slice(0, 120),
      visitorPhone: String(visitorPhone || '').slice(0, 30),
      serviceInterested: String(serviceInterested || 'General IT Consultation').slice(0, 120),
      leadCaptured: Boolean(leadCaptured),
      leadId: leadId ? String(leadId).slice(0, 60) : undefined,
      messages: sanitizedMessages,
      startedAt: startedAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    // Always persist to local store
    upsertStoredChatSession(sessionRecord);

    // Also persist to Supabase if configured
    if (isSupabaseConfigured()) {
      try {
        const supabase = createAdminSupabaseClient();
        await supabase.from('chat_sessions').upsert(
          {
            session_id: sessionRecord.sessionId,
            visitor_name: sessionRecord.visitorName,
            visitor_email: sessionRecord.visitorEmail,
            visitor_phone: sessionRecord.visitorPhone,
            service_interested: sessionRecord.serviceInterested,
            lead_captured: sessionRecord.leadCaptured,
            lead_id: sessionRecord.leadId || null,
            messages: sessionRecord.messages,
            started_at: sessionRecord.startedAt,
            updated_at: sessionRecord.updatedAt
          },
          { onConflict: 'session_id' }
        );
      } catch (dbErr) {
        console.error('[Supabase Chat Session Upsert Warning]', dbErr);
      }
    }

    return NextResponse.json({
      success: true,
      session: sessionRecord
    });
  } catch (err: unknown) {
    console.error('[Save Chat Logs API Error]', err);
    return NextResponse.json({ error: 'Failed to save chat session' }, { status: 500 });
  }
}

