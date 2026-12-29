/**
 * account-files — يمحو من خدمة التخزين ملفّاتِ الحسابات المحذوفة (v17.51)
 *
 * القاعدةُ تقول أيُّ ملفٍّ يُمحى (`account_files_due`)، وهذه تمحوه وتسأل من جديد حتى لا يبقى ما لم يُسأل عنه. والحكمُ كلُّه هناك:
 * لا يصل من الخارج اسمُ ملفٍّ ولا معرّفُ حساب. والقائمةُ بالدور بين الحسابات، فلا يحجب حسابٌ ملفّاتُه كثيرةٌ غيرَه.
 *
 * تناديها `taki_erased_accounts_night` كلَّ ليلةٍ بسرٍّ لا يعرفه غيرُهما. ونداءٌ يتكرّر أو ينقطع لا يضرّ: ما مُحي لا يعود
 * في السؤال التالي، وما بقي يعود الليلةَ القادمة.
 *
 * 🪤 خدمةُ التخزين تجيب بنجاحٍ عن ملفٍّ لم تمحُه (ليس في الجواب) ⇒ يُعدّ ما في الجواب لا ما طُلب. والدليلُ الأخيرُ المستودعُ:
 *    لا تُخرج القاعدةُ ملفّاً من قائمتها حتى يختفي منه، وما بقي أسبوعاً تُبلَّغ به الإدارة.
 */
import { createClient } from 'npm:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const service = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

const BUCKETS = ['deals', 'chat', 'complaints', 'verifications'];
const BATCH = 100;
const BUDGET_MS = 45_000;

type Due = { bucket: string; names: string[] };

const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

/** المقارنةُ على بصمتين بطولٍ واحد: زمنُها لا يقول أين اختلف السرّان ولا كم طولُه. */
async function sameSecret(a: string, b: string): Promise<boolean> {
    const digest = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
    const [x, y] = await Promise.all([digest(a), digest(b)]);
    let diff = 0;
    for (let i = 0; i < x.length; i += 1) diff |= x[i] ^ y[i];
    return diff === 0;
}

async function sweep(): Promise<Response> {
    const end = Date.now() + BUDGET_MS;
    let asked = 0;
    let removed = 0;
    while (Date.now() < end) {
        const { data, error } = await service.rpc('account_files_due', { p_limit: 500 });
        if (error) {
            console.error('account_files_due', error.code, error.message);
            return json(502, { error: 'DB', removed });
        }
        const due = (data ?? []) as Due[];
        if (due.length === 0) {
            if (removed === asked) return json(200, { done: true, removed });
            console.error('not removed', asked - removed);
            return json(502, { error: 'NOT_REMOVED', removed });
        }

        for (const { bucket, names } of due) {
            if (!BUCKETS.includes(bucket)) return json(502, { error: 'BUCKET', removed });
            asked += names.length;
            for (let i = 0; i < names.length; i += BATCH) {
                const { data: gone, error: failed } = await service.storage.from(bucket).remove(names.slice(i, i + BATCH));
                // ملفٌّ لا يُمحى لا يحبس ما بعده: يُكتب، ويعود في السؤال التالي فيُعرف.
                if (failed) console.error('remove', bucket, failed.message);
                removed += gone?.length ?? 0;
            }
        }
    }
    return json(200, { done: false, removed });
}

Deno.serve(async (req: Request) => {
    if (req.method !== 'POST') return json(405, { error: 'METHOD_NOT_ALLOWED' });
    const body = await req.json().catch(() => null);
    if (body?.op !== 'sweep') return json(404, { error: 'UNKNOWN_OP' });

    const { data, error } = await service.from('app_secrets').select('value').eq('key', 'account_files_secret').maybeSingle();
    if (error) {
        console.error('app_secrets', error.code, error.message);
        return json(502, { error: 'DB' });
    }
    if (!data?.value || !(await sameSecret(String(data.value), req.headers.get('x-taki-sweep') ?? ''))) return json(401, { error: 'AUTH_REQUIRED' });
    return sweep();
});
