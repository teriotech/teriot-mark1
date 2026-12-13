import { NextRequest, NextResponse } from 'next/server';
import OpenAI from 'openai';

const openai = new OpenAI({
  apiKey: process.env.SUMOPOD_API_KEY,
  baseURL: process.env.SUMOPOD_BASE_URL || 'https://ai.sumopod.com/v1',
});

// Helper membersihkan field kosong/null agar JSON lebih hemat token
function compactData(obj: unknown): unknown {
  if (Array.isArray(obj)) {
    return obj.map(compactData);
  }
  if (obj !== null && typeof obj === 'object') {
    return Object.fromEntries(
      Object.entries(obj as Record<string, unknown>)
        .filter(([, v]) => v !== null && v !== '' && v !== undefined)
        .map(([k, v]) => [k, compactData(v)])
    );
  }
  return obj;
}

// Memetakan URL path menjadi nama modul/halaman yang mudah dipahami AI
function resolvePageIdentity(pathname: string): string {
  const cleanPath = pathname.toLowerCase();
  if (cleanPath === '/' || cleanPath === '') return 'Dashboard / Beranda Utama Transindo';
  if (cleanPath.includes('cost_analysist') || cleanPath.includes('cost-analysis'))
    return 'Modul Management - Cost Analysis (Analisis Biaya Produksi/Material)';
  if (cleanPath.includes('create_bom') || cleanPath.includes('bom'))
    return 'Modul Management - Create BOM (Bill of Materials)';
  if (cleanPath.includes('master_material'))
    return 'Modul Management - Master Material (Data Induk Material)';
  if (cleanPath.includes('material_qo'))
    return 'Modul Management - Material QO (Quotation / Order Material)';
  if (cleanPath.includes('project'))
    return 'Modul Management - Project Management';
  if (cleanPath.includes('machine_injection'))
    return 'Monitoring Mesin - Machine Injection';
  if (cleanPath.includes('machine_press_summary'))
    return 'Monitoring Mesin - Machine Press Summary';
  if (cleanPath.includes('machine_press'))
    return 'Monitoring Mesin - Machine Press';

  return `Halaman Aplikasi (${pathname})`;
}

// Ambil data dari seluruh endpoint /api/management/* dalam format ringkas
async function fetchManagementData(baseUrl: string, cookieHeader: string | null) {
  const endpoints = [
    '/api/management/cost_analysist',
    '/api/management/create_bom',
    '/api/management/master_material',
    '/api/management/material_qo',
    '/api/management/project',
  ];

  const results: Record<string, unknown> = {};

  await Promise.all(
    endpoints.map(async (endpoint) => {
      try {
        const res = await fetch(`${baseUrl}${endpoint}`, {
          headers: cookieHeader ? { Cookie: cookieHeader } : {},
          cache: 'no-store',
        });

        if (res.ok) {
          const json = await res.json();
          const cleaned = compactData(json);
          const serialized = JSON.stringify(cleaned);

          results[endpoint.replace('/api/management/', '')] =
            serialized.length > 5500
              ? `${serialized.slice(0, 5500)}...[truncated]`
              : cleaned;
        }
      } catch (err) {
        console.error(`Error fetching ${endpoint}:`, err);
      }
    })
  );

  return results;
}

export async function POST(req: NextRequest) {
  try {
    const { messages, pageContext, model } = await req.json();
    const selectedModel = model || 'glm-5.3-flash';

    // 1. Handling khusus model Embedding
    if (selectedModel === 'text-embedding-3-small') {
      const lastUserMessage = messages[messages.length - 1]?.content || '';
      const embeddingResponse = await openai.embeddings.create({
        model: 'text-embedding-3-small',
        input: lastUserMessage,
      });

      const vector = embeddingResponse.data[0]?.embedding || [];
      return NextResponse.json({
        reply: [
          `• **Status:** Embedding berhasil dibuat`,
          `• **Model:** \`text-embedding-3-small\``,
          `• **Dimensi:** ${vector.length}`,
          `• **Preview Vector:** \`[${vector.slice(0, 5).map((n) => n.toFixed(4)).join(', ')}, ...]\``,
        ].join('\n'),
      });
    }

    // 2. Ambil data manajemen & identifikasi halaman aktif
    const host = req.headers.get('host');
    const protocol = host?.includes('localhost') ? 'http' : 'https';
    const origin =
      req.nextUrl.origin ||
      (host ? `${protocol}://${host}` : '') ||
      (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000');

    const cookieHeader = req.headers.get('cookie');
    const managementData = await fetchManagementData(origin, cookieHeader);

    const activePath = pageContext?.url || '/';
    const resolvedModule = resolvePageIdentity(activePath);
    const headingsText = Array.isArray(pageContext?.headings) && pageContext.headings.length > 0
      ? pageContext.headings.join(' | ')
      : '-';
    const interactiveText = Array.isArray(pageContext?.components) && pageContext.components.length > 0
      ? pageContext.components.join(' | ')
      : '-';

    // 3. System Prompt dengan kesadaran konteks halaman aktif + database + umum
    const systemPrompt = `Anda adalah **TransAI**, asisten AI resmi dari Transindo yang cerdas, serba bisa, dan memahami layar aplikasi pengguna secara real-time.

ATURAN PERILAKU & JAWABAN:
1. **Kesadaran Halaman Aktif (Page-Aware):** Secara default, anggap pengguna sedang melihat halaman **${resolvedModule}** (\`${activePath}\`). Jika pengguna bertanya "ini halaman apa", menanyakan angka/teks/tabel/tombol/komponen yang tampil di layar, atau meminta summary tanpa menyebut nama halaman, langsung hubungkan dengan **KONTEKS HALAMAN AKTIF** di bawah.
2. **Integrasi Data Management:** Jika pertanyaan berkaitan dengan data bisnis/operasional (Cost Analysis, BOM, Master Material, Material QO, Project), gunakan **DATA MANAGEMENT** secara akurat.
3. **Pertanyaan Umum:** Anda juga boleh menjawab pertanyaan umum di luar sistem (teknis, perhitungan, konsep industri, dll.) secara akurat dan membantu.
4. **Format Hemat Token:**
   - Sapa user singkat di baris pertama (maksimal 1 kalimat).
   - Gunakan **poin-poin (bullet points)** yang rapi, padat, dan langsung ke inti.
   - Tebalkan (**bold**) label penting, nama komponen, kode material, dan angka akurat.

KONTEKS HALAMAN AKTIF SAAT INI:
• **Modul / Halaman:** ${resolvedModule}
• **Path URL:** ${activePath}
• **Document Title:** ${pageContext?.title || '-'}
• **Judul/Section di Layar:** ${headingsText}
• **Komponen/Tombol/Filter Aktif:** ${interactiveText}
• **Konten & Teks Halaman:**
${(pageContext?.content || '-').slice(0, 4000)}

DATA MANAGEMENT (/api/management):
${JSON.stringify(managementData)}`;

    const recentMessages = Array.isArray(messages) ? messages.slice(-6) : [];

    const completion = await openai.chat.completions.create({
      model: selectedModel,
      messages: [
        { role: 'system', content: systemPrompt },
        ...recentMessages,
      ],
      temperature: 0.25,
      max_tokens: 750,
    });

    const reply =
      completion.choices[0]?.message?.content ||
      '• Maaf, TransAI belum dapat memproses permintaan Anda saat ini.';

    return NextResponse.json({ reply });
  } catch (error: unknown) {
    console.error('Chat API Error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Terjadi kesalahan pada server.';
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}