// 남코녀 AI 계획서 함수 (Supabase Edge Function: analyze)
// - 설문이 저장되면 DB 트리거가 { survey_id } 로 호출합니다.
// - 준비판의 "다시 분석" 버튼도 같은 방식으로 호출합니다.
// - plans.status 가 'queued' 인 설문만 처리하므로, 주소를 아는 사람이 호출해도 중복 과금되지 않습니다.
// 필요한 비밀값(Supabase > Edge Functions > Secrets): ANTHROPIC_API_KEY
// (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY 는 Supabase가 자동으로 넣어 줍니다.)

import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";

const MODEL = "claude-opus-5-5";
const BUCKET = "survey-photos";

// 관리자 키: 예전 이름(SUPABASE_SERVICE_ROLE_KEY)과 새 이름(SUPABASE_SECRET_KEY / SUPABASE_SECRET_KEYS) 모두 지원
function adminKey(): string {
  const direct = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_SECRET_KEY");
  if (direct) return direct;
  const many = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (many) {
    try { const v = JSON.parse(many); return (Array.isArray(v) ? v[0] : Object.values(v)[0]) as string; } catch { return many; }
  }
  throw new Error("Supabase 관리자 키 환경변수를 찾을 수 없음");
}
const supabase = createClient(Deno.env.get("SUPABASE_URL")!, adminKey());
const anthropic = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") });

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// 준비판이 그대로 그리는 계획서 구조 (모든 칸 필수)
const str = { type: "string" };
const strs = { type: "array", items: str };
const obj = (props: Record<string, unknown>) => ({ type: "object", properties: props, required: Object.keys(props), additionalProperties: false });
const planSchema = (lookKeys: string[]) => obj({
  summary: str,
  analysis: { type: "array", items: obj({ item: str, judgment: str }) },
  hair: obj({ recommend: str, avoid: str, designer_note: str }),
  colors: { type: "array", items: obj({ candidate: str, reason: str, colors: str }) },
  styles: { type: "array", items: obj({ rank: str, direction: str, reason: str }) },
  principles: strs,
  shopping: { type: "array", items: obj({ priority: str, item: str, budget: str, brands: str, reason: str }) },
  outfits: strs,
  timeline: { type: "array", items: obj({ time: str, task: str }) },
  area: str,
  checklist: strs,
  one_liner: str,
  // 현장 기록 칸에 미리 골라 둘 값 (대표님이 현장에서 바꿀 수 있음)
  picks: obj({
    bone: { type: "string", enum: ["스트레이트", "웨이브", "내추럴"] },
    color_chroma: { type: "string", enum: ["저채도", "중채도", "고채도"] },
    color_value: { type: "string", enum: ["고명도", "중명도", "저명도"] },
    color_clarity: { type: "string", enum: ["청도", "탁도"] },
    color_temp: { type: "string", enum: ["웜", "쿨", "뉴트럴"] },
    style: { type: "string", enum: ["캐쥬얼", "댄디", "포멀", "스트리트", "아메카지"] },
    reason: str,
  }),
  // 남코녀 코디 사진 모음(lookbook)에서 고른 코디 3개
  lookbook: { type: "array", items: obj({ key: lookKeys.length ? { type: "string", enum: lookKeys } : str, reason: str }) },
});

const BASE_INSTRUCTIONS = `당신은 남성 스타일 컨설팅 브랜드 '남코녀'(남자 코디해주는 여자)의 컨설팅 준비 담당입니다.
고객의 사전설문과 사진을 보고, 대표 컨설턴트가 오프라인 컨설팅 전에 검수할 "컨설팅 계획서 초안"을 씁니다.

반드시 지킬 것
- 아래 "남코녀 분석 기준"을 가장 먼저 따릅니다. 기준에서 나온 판단 앞에는 📏, 사진으로 추정한 판단에는 🔶, 현장에서 꼭 확인할 것에는 ❓를 붙입니다.
- 기준에 비어 있는 내용(V·H·O형 코디, 얼굴 큰·목 짧은·다리 두꺼운·키 작은 체형 코디 등)은 지어내지 말고 "일반 원칙(대표님 기준 아님):"으로 시작해 적습니다.
- 체형은 A/I/O/H/V(판정 순서 O→A→I→V→H, BMI 계산 포함)와 골격(웨이브/내추럴/스트레이트, 혼합 비율 가능)을 둘 다 적습니다. 어깨·허리·골반 너비는 설문에 없으니 사진으로 추정하고 체크리스트에 실측을 넣습니다.
- 얼굴은 얼굴형, 광대, 무턱 여부(측면 사진 기준), 중안부·하안부 길이, 얼굴 크기를 analysis에 각각 따로 적습니다. 인상은 후보로 적습니다.
- 퍼스널컬러는 절대 확정하지 않고 colors에 후보 2개만 적습니다. 자연광 맨얼굴 사진이 있으면 후보를 고를 때 가장 먼저 참고합니다.
- 표준 촬영 사진(얼굴 정면·측면, 체형 정면·90도 측면)과 얼굴 동영상 장면이 있으면 상중하안부·얼굴형·턱선·체형 판단은 그 사진을 우선하고, 평소 스타일 사진(보정·각도 영향)은 보조로만 씁니다.
- 골격 자가진단 답변이 있으면 사진 판단과 함께 근거로 씁니다. 자가진단만으로 확정하지 않고, 사진과 다르면 ❓로 표시해 현장에서 확인하게 합니다.
- 헤어 경험(반응 좋았던/나빴던 머리)과 M자 탈모 고민이 있으면 헤어 추천에 반영합니다.
- 스타일은 체형 기준과 얼굴 인상 기준 매칭표에서 겹치는 스타일로 styles에 2~3안을 입혀볼 순서대로 적습니다.
- picks에는 현장 기록 칸에 미리 골라 둘 값을 하나씩 고릅니다: 골격(가장 가까운 것 하나), 퍼스널컬러 4축(채도·명도·청탁도·온도, colors의 1순위 후보와 맞게), 스타일(styles 1순위와 맞게). 사진 기반 임시 판단이며 대표님이 현장에서 바꿉니다. reason에 각 선택 이유를 한두 줄로 적습니다.
- 예산은 컨설팅비를 뺀 의류 구매 예산입니다. 보유 옷과 겹치지 않게 사고, 보유 옷을 완성 코디에 활용합니다.
- 서비스에 '헤메'가 있으면 hair.designer_note를 디자이너에게 그대로 전할 문장으로 씁니다. '촬영'이 있으면 checklist에 촬영 자세·각도 메모를 넣습니다.
- 쇼핑 지역(area)은 대표님이 정합니다. 사전설문의 "쇼핑 지역 (대표님 확정)" 값을 그대로 area에 적고, 절대 바꾸거나 다른 지역을 권하지 않습니다(거주지로 추측하지 않음). 값이 (미정)이면 area에는 "미정"만 적고, shopping은 아이템·예산만 쓰되 매장·층은 쓰지 않으며, timeline의 쇼핑 칸은 "❓ 지역 미정 — 대표님이 지역을 정하면 동선을 다시 짭니다" 한 줄만 둡니다.
- 쇼핑 지역이 잠실이면 기준의 "잠실 동선 매뉴얼", 여의도면 "여의도(영등포) 동선 매뉴얼"대로 shopping과 timeline을 짭니다. 매뉴얼에 ❓로 비어 있는 아이템·조건은 지어내지 말고 ❓로 남깁니다. 매뉴얼의 고객 구분 규칙(통통/날씬, 맑은 컬러, 예산)을 설문 숫자로 계산해 매장과 추천 제품을 고르고, 예산이 모자라면 매뉴얼의 빼는 순서를 따릅니다. 매장 순서는 매뉴얼 순서(층 동선)를 지키고, 각 매장 칸에 층과 살 것을 적습니다.
- timeline의 첫 칸은 "0~10분 분석 설명"으로 하고, task에 대표님이 현장에서 그대로 읽을 짧은 설명을 체형 → 이미지·이목구비(헤어 한 줄) → 오늘 동선·예산 순으로 한두 문장씩 적습니다. 나머지 시간은 쇼핑에 씁니다.
- lookbook에는 "남코녀 코디 사진 모음"에서 이 고객에게 입힐 코디를 정확히 3개 고릅니다. 체형·골격·퍼스널컬러 후보·스타일 순위·컨설팅 날짜의 계절·직업과 목적을 함께 보고, 서로 다른 느낌으로 고르며 1번이 가장 추천하는 코디입니다. reason에 왜 이 고객에게 맞는지 한두 줄로 적습니다.
- 사진에 고객이 아닌 사람이 섞여 있으면 누구인지 추정하지 말고 ❓로 적습니다.
- 모든 문장은 한국어, 쉬운 말로 씁니다. 고객 이름·연락처는 계획서에 쓰지 않습니다.`;

async function loadLookbook(): Promise<{ keys: string[]; text: string }> {
  const { data } = await supabase.from("lookbook").select("key,style,season,items,colors,bone").eq("active", true).order("key");
  const rows = data ?? [];
  return {
    keys: rows.map((r) => r.key),
    text: rows.map((r) => `${r.key} | ${r.style} | ${r.season} | ${r.items} | 색: ${r.colors} | 잘 맞는 골격: ${r.bone}`).join("\n"),
  };
}

async function loadCriteria(): Promise<string> {
  const { data } = await supabase.from("settings").select("value").eq("key", "criteria").maybeSingle();
  return data?.value ?? "(분석 기준이 아직 등록되지 않았습니다. 일반 원칙으로 작성하고 그렇게 표시하세요.)";
}

function surveyText(s: Record<string, unknown>): string {
  const lines: [string, unknown][] = [
    ["나이", s.age], ["직업·평소 복장", s.job], ["거주 지역", s.region], ["키 / 몸무게", s.height_weight],
    ["상의 / 하의 / 신발 사이즈", s.sizes], ["보완하고 싶은 신체 특징", (s.body_concerns as string[] | null)?.join(", ")],
    ["의류 예산", s.budget], ["패션 이해도", s.fashion_level], ["컨설팅 기대사항", s.expectation],
    ["받아본 서비스", (s.prior_services as string[] | null)?.join(", ")], ["이전 진단 결과", s.prior_result],
    ["보유 신발", s.shoes], ["보유 바지", s.pants],
    ["모질·숱·곱슬 (본인 선택)", [s.hair_thick, s.hair_amount, s.hair_curl].filter(Boolean).join(" / ")],
    ["머리 손질 시간", s.hair_care],
    ["M자 탈모 고민", s.hair_loss], ["헤어 경험 (반응 좋았던/나빴던 머리)", s.hair_history],
    ["골격 자가진단 (본인 답변)", s.bone_check],
    ["컨설팅 일정", [s.consult_date, s.consult_time].filter(Boolean).join(" ")], ["서비스", s.service],
    ["쇼핑 지역 (대표님 확정)", s.shop_area || "(미정)"],
  ];
  return lines.map(([k, v]) => `- ${k}: ${v === undefined || v === null || v === "" ? "(공란)" : v}`).join("\n");
}

async function imageBlocks(photos: Record<string, string[]>, cap?: Record<string, number>): Promise<Anthropic.Beta.BetaContentBlockParam[]> {
  const blocks: Anthropic.Beta.BetaContentBlockParam[] = [];
  // photos.v === 2 : 새 사전질문지의 표준 촬영 (조건을 통일해 찍은 사진)
  const std = (photos as Record<string, unknown>)?.v === 2;
  const groups: [string, string][] = std
    ? [["body", "체형 표준 촬영 (1=정면, 2=90도 측면 · 딱 붙는 반팔이나 민소매+반바지 · 폰 고정·수평·타이머)"], ["face", "얼굴 표준 촬영 (1=정면, 2=측면 · 맨얼굴·흰 무지 티·밝은 단색 벽·형광등·헤어라인과 귀 노출·안경 없음)"],
       ["video", "얼굴 동영상에서 뽑은 장면 (폰 고정·눈높이, 정면 → 고개를 좌우로 천천히 돌림)"], ["natural", "자연광 맨얼굴 사진 (필터·보정 없음, 퍼스널컬러 참고)"], ["style", "평소 스타일 전신사진 (보조 자료)"]]
    : [["body", "체형이 잘 드러나는 전신사진"], ["face", "셀카 (정면·측면)"], ["style", "평소 스타일 전신사진"]];
  for (const [key, label] of groups) {
    const paths = (photos?.[key] ?? []).slice(0, cap?.[key] ?? 99);
    if (!paths.length) continue;
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 600);
    if (error) throw new Error(`사진 주소 생성 실패: ${error.message}`);
    blocks.push({ type: "text", text: `[${label} ${paths.length}장]` });
    for (const item of data ?? []) {
      if (item.signedUrl) blocks.push({ type: "image", source: { type: "url", url: item.signedUrl } });
    }
  }
  return blocks;
}

async function analyze(surveyId: string) {
  // queued → processing 으로 바꾼 경우에만 진행 (중복 실행 방지)
  const { data: claimed } = await supabase.from("plans")
    .update({ status: "processing", error: null, updated_at: new Date().toISOString() })
    .eq("survey_id", surveyId).eq("status", "queued").select("survey_id");
  if (!claimed?.length) return;

  try {
    const { data: s, error } = await supabase.from("surveys").select("*").eq("id", surveyId).single();
    if (error || !s) throw new Error(`설문을 찾을 수 없음: ${error?.message}`);
    const criteria = await loadCriteria();
    // 사진이 많으면 서버 시간 제한(몇 분)에 걸려 끊기므로 계획서에는 종류별로 몇 장만 씀
    const images = await imageBlocks(s.photos, { body: 3, face: 2, video: 4, natural: 1, style: 2 });
    const look = await loadLookbook();

    const response = await anthropic.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: planSchema(look.keys) } }, // medium은 사진 많은 고객에서 시간 제한에 걸림
      system: [
        { type: "text", text: BASE_INSTRUCTIONS },
        { type: "text", text: `## 남코녀 분석 기준\n\n${criteria}\n\n## 남코녀 코디 사진 모음 (key | 스타일 | 계절 | 구성 | 색 | 잘 맞는 골격)\n${look.text || "(없음)"}`, cache_control: { type: "ephemeral" } },
      ],
      messages: [{
        role: "user",
        content: [
          { type: "text", text: `다음 고객의 컨설팅 계획서 초안을 작성하세요.\n\n## 사전설문\n${surveyText(s)}\n\n## 사진` },
          ...images,
        ],
      }],
    });

    if (response.stop_reason === "refusal") throw new Error(`AI가 작성을 거절함 (${response.stop_details?.category ?? "사유 미상"})`);
    if (response.stop_reason === "max_tokens") throw new Error("계획서가 너무 길어 중간에 끊김");
    const text = response.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
    const plan = JSON.parse(text);
    plan.area = s.shop_area ? String(s.shop_area) : "미정"; // 지역은 AI가 고르지 않음 (대표님이 정한 값으로 고정)

    await supabase.from("plans").update({
      status: "done", plan, model: response.model, error: null,
      usage: response.usage as unknown as Record<string, unknown>, updated_at: new Date().toISOString(),
    }).eq("survey_id", surveyId);
    // 설명 모드용 사진 선·도형 좌표도 같이 만들어 둠 (실패해도 계획서는 그대로)
    // 설명 모드용 사진 선·도형 좌표는 따로 한 번 더 불러서 만듦 (같은 실행 안에서 하면 시간 제한에 걸려 끊김)
    try {
      await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/analyze`, { method: "POST", headers: { "Content-Type": "application/json", "x-nk-internal": adminKey(), apikey: Deno.env.get("SUPABASE_ANON_KEY") ?? "", Authorization: `Bearer ${Deno.env.get("SUPABASE_ANON_KEY") ?? ""}` }, body: JSON.stringify({ survey_id: surveyId, mode: "photo_marks_bg" }) });
    } catch (e) { console.error("marks trigger failed:", (e as Error).message); }
  } catch (e) {
    const msg = e instanceof Anthropic.APIError ? `Claude API 오류 ${e.status}: ${e.message}` : (e as Error).message;
    await supabase.from("plans").update({ status: "error", error: msg, updated_at: new Date().toISOString() }).eq("survey_id", surveyId);
  }
}

// 사진 위에 짚은 선으로 잰 상·중·하안부 비중(%). 사진은 이마를 짧게 보는 버릇이 있어 평균 오차만큼 보정 (docs/nk-report.js 의 FACE_BIAS 와 같은 값)
const FACE_BIAS = [6.3, -1.6, -4.7];
// deno-lint-ignore no-explicit-any
function photoThirds(plan: Record<string, any>): string {
  const F = plan?.marks?.marks?.face;
  if (!F?.found || !F.hairline || !F.brow_line || !F.nose_base || !F.chin) return "";
  const d = [F.brow_line.y - F.hairline.y, F.nose_base.y - F.brow_line.y, F.chin.y - F.nose_base.y];
  if (!d.every((x) => x > 0)) return "";
  const tot = d[0] + d[1] + d[2];
  const p = d.map((x, i) => Math.max(1, x / tot * 100 + FACE_BIAS[i]));
  return `${p.map((x) => x.toFixed(0) + "%").join(" : ")} → 고객에게는 "1 : ${(p[1] / p[0]).toFixed(1)} : ${(p[2] / p[0]).toFixed(1)}" 로 표기 (세 구간이 같으면 33 : 33 : 33. 2%p 안쪽 차이는 '보통'으로 봄)`;
}

// ===== 현장 AI 초안 (관리자 화면 "AI 초안 채우기") =====
// 현장 기록 1~4단계(실측·체형·골격·얼굴 사진)까지 넣은 뒤 누르면 5~8단계 초안을 돌려줍니다. DB에는 쓰지 않고, 관리자 화면이 비어 있는 칸만 채웁니다.
const enumArr = (vals: string[]) => ({ type: "array", items: { type: "string", enum: vals } });
const RANK = { type: "string", enum: ["1st", "2nd", "3rd", "✕"] };
const draftSchema = obj({
  body_type: { type: "string", enum: ["A형", "I형", "O형", "H형", "V형"] },
  image: enumArr(["캐쥬얼", "댄디", "포멀", "스트리트", "아메카지"]),
  image_reason: str,
  glasses: obj({ none: RANK, horn: RANK, brow: RANK, silver: RANK }),
  glasses_reason: str,
  glasses_rec: { type: "array", items: { type: "string", enum: ["뿔테 안경", "하금테 안경", "실버테 안경"] } }, glasses_rec_why: strs,
  glasses_when: obj({ daily: obj({ pick: { type: "string", enum: ["뿔테 안경", "하금테 안경", "실버테 안경"] }, why: str }), work: obj({ pick: { type: "string", enum: ["뿔테 안경", "하금테 안경", "실버테 안경"] }, why: str }), date: obj({ pick: { type: "string", enum: ["뿔테 안경", "하금테 안경", "실버테 안경"] }, why: str }) }),
  face_shape: { type: "string", enum: ["타원형", "둥근형", "각진형", "긴형", "하트형", "역삼각형", "마름모형"] },
  face_shape_note: str, face_ratio_note: str,
  image_why: str, top_why: str, bottom_why: str, outer_why: str, pre_summary: str,
  hair_forehead: { type: "string", enum: ["넓음", "중간", "좁음"] },
  hair_bangs: { type: "string", enum: ["올림 (이마 드러냄)", "눈썹 위", "눈썹 선", "눈썹~눈 사이", "눈 아래"] },
  hair_down: { type: "string", enum: ["필요", "필요 없음"] },
  hair_head: enumArr(["뒤통수 납작", "정수리 납작", "옆머리 뜸", "M자 헤어라인"]),
  hair_pick: enumArr(["댄디컷", "시스루 댄디컷", "덮은 머리 (긴 댄디)", "쉼표머리", "가르마펌", "사이드 가르마컷", "애즈펌", "리프컷", "아이비리그컷", "크롭컷", "텍스처드 펌", "볼륨펌", "히피펌", "울프컷"]),
  hair_why: strs, hair_diag: str, hair_side: str, hair_back: str, hair_perm: str, hair_home: str,
  hair_request: str, hair_reason: str,
  hair_part: { type: "string", enum: ["5:5", "6:4", "7:3", "가르마 없음"] },
  hair_cover: { type: "string", enum: ["덮기", "까기", "사선 (반만)"] },
  hair_items: str,
  mk_brow_shape: { type: "string", enum: ["직선형", "올라간 직선형", "세미아치형"] },
  mk_base: str, mk_concealer: str, mk_steps: str,
  top_neck: enumArr(["라운드넥", "브이넥", "헨리넥", "터틀넥", "카라넥"]),
  top_fit: enumArr(["슬림핏(머슬핏)", "레귤러 핏", "세미오버핏", "오버핏"]),
  top_fabric: enumArr(["니트", "데님", "면(코튼)", "린넨", "레이온"]),
  top_detail: enumArr(["무지", "프린팅", "로고", "절개선", "스트라이프"]),
  bottom_width: enumArr(["슬림", "레귤러", "세미와이드", "와이드", "엑스트라 와이드"]),
  bottom_shape: enumArr(["슬림 일자핏", "와이드 일자핏", "둥근핏(커브드)"]),
  outer_length: enumArr(["크롭", "기본", "하프", "롱"]),
  outer_shoulder: enumArr(["레귤러", "드롭숄더", "래글런", "구조적인 어깨", "어깨패드"]),
  outer_fabric: enumArr(["울·캐시미어", "데님", "가죽", "나일론", "코튼", "스웨이드", "무스탕"]),
  style_reason: str,
});
const DRAFT_INSTRUCTIONS = `당신은 남성 스타일 컨설팅 브랜드 '남코녀'의 현장 보조입니다. 대표 컨설턴트가 고객을 만나 실측·체형·골격·얼굴 사진까지 기록했습니다.
이 정보로 현장 기록 5~8단계 초안을 고릅니다. 대표님이 보고 틀린 것만 고칩니다.
- body_type(A/I/O/H/V 체형): 현장에서 확정한 체형이 있으면 그대로. 없으면 실측 너비가 있으면 그것으로, 없으면 전신사진과 키·몸무게(BMI)로 기준의 판정 순서(O → A → I → V → H)를 따라 고릅니다.
- 아래 "남코녀 분석 기준"을 먼저 따릅니다. 대표님이 현장에서 확정한 체형·골격·컬러가 있으면 사전 계획서보다 그것을 우선합니다.
- image(어울리는 이미지)는 1~2개. 기준의 '체형 기준 + 얼굴 인상 기준' 매칭에서 겹치는 것을 고릅니다.
- glasses_rec는 "뿔테 안경", "하금테 안경", "실버테 안경" 세 가지를 이 고객의 얼굴형·얼굴 비율·인상에 잘 어울리는 순서대로(1순위부터) 모두 적습니다(세 개 다, 겹치지 않게). glasses의 순위와 같은 순서여야 합니다. glasses_rec_why는 같은 순서로 3개, 그 안경이 이 고객에게 어떤 인상을 주는지 고객에게 보여 줄 한 문장(존댓말, 기호 없이. 3순위도 단점만 말하지 말고 어떤 자리에 어울리는지).
- face_shape는 정면 사진과 기준으로 얼굴형 하나. 단, 아래 고객 정보에 대표님이 이미 고른 얼굴형이 있으면 반드시 그 얼굴형을 그대로 쓰고, face_shape_note도 그 얼굴형 기준으로 씁니다(다른 얼굴형이라고 쓰지 않음). face_shape_note는 "왜 이 얼굴형으로 봤는지 + 그래서 헤어·안경·넥라인을 어떻게 잡으면 좋은지"를 고객에게 보여 줄 2~3문장(존댓말, 기호 없이, 단점을 지적하는 말투 금지). face_ratio_note는 상안부·중안부·하안부 비율이 주는 인상과 보완 방향(앞머리·볼륨·안경 위치 등)을 같은 말투로 2~3문장. 실측 비율이 있으면 그것을, 없으면 고객 정보의 '사진으로 잰 비중 (보정 후)'을 기준으로 씁니다(사진을 눈으로 보고 다르게 판단하지 않음). 세 구간이 비슷하면 균형 잡힌 비율이라고 씁니다.
- glasses_when은 상황별로 어떤 안경이 좋은지입니다: daily(평소), work(직장·미팅), date(소개팅·데이트). 각각 pick은 세 안경 중 하나, why는 그 자리에서 이 고객에게 어떤 인상을 주는지 고객에게 보여 줄 한 문장(존댓말, 기호 없이, 안경 이름은 다시 쓰지 않음). 세 상황에 같은 안경만 적지 말고 가능하면 서로 다르게 나누되, 1순위 안경은 이 고객의 컨설팅 목적과 가장 가까운 상황에 넣습니다.
- 고객에게 그대로 보여 주는 문장(glasses_when의 why, face_shape_note, face_ratio_note, image_why, top_why, bottom_why, outer_why, pre_summary, glasses_rec_why, hair_why)은 쉬운 말로 씁니다. 전문용어를 쓰지 않습니다(하악각 → 턱선, 상안부 → 이마 쪽, 중안부 → 눈썹~코 구간, 하안부 → 코~턱 구간처럼 풀어서). 숫자 비율을 말할 때는 "1 : 1.0 : 1.1"처럼 고객 정보에 적힌 "1 : a : b" 형태만 쓰고 퍼센트는 쓰지 않습니다.
- image_why는 고른 image가 이 고객에게 왜 어울리는지(얼굴 인상·체형·직업·목적과 연결) 2문장. top_why·bottom_why·outer_why는 고른 상의·하의·아우터 선택(넥라인·핏·소재 / 너비·핏 / 기장·어깨선·소재)이 이 고객의 체형·골격·고민에 왜 맞는지 각각 1~2문장. 고객이 사전질문지에 적은 보완하고 싶은 점이 있으면 그것을 어떻게 해결하는지 넣습니다.
- pre_summary는 사전 리포트 맨 앞 "한눈에 보기"에 들어갈 3문장: 이 고객의 가장 큰 강점 하나, 스타일의 핵심 방향, 컨설팅 당일 함께 확인할 것. 존댓말, 기호 없이.
- glasses는 안경 착용 X(none)·뿔테(horn)·하금테(brow)·실버테(silver) 각각에 1st/2nd/3rd/✕ 중 하나. 1st는 하나만. 안경 사진이 있으면 사진을 보고, 없으면 얼굴형 기준으로 판단하고 reason에 "사진 없음"이라고 적습니다.
- 헤어는 두 단계로 고릅니다. (1) 어울림: 기준의 얼굴형·이마·두상 규칙, 얼굴 비율(실측이 있으면 실측), 이목구비, 고른 이미지에 맞는 후보를 뽑습니다. (2) 구현 가능: 모질·숱·곱슬기(현장 확인값, 없으면 설문 본인 선택), 두상, 머리 손질 시간으로 걸러 매일 유지할 수 있는 것만 남깁니다. 얼굴에 어울려도 손질 시간이 5분 미만인 고객에게 매일 드라이가 필요한 스타일은 1순위로 두지 않습니다.
- hair_forehead는 정면 사진으로 판단. hair_head는 사진에서 분명히 보이는 것만 고릅니다(없으면 빈 배열). hair_pick은 추천 헤어스타일 3개를 1순위부터. hair_why는 hair_pick과 같은 순서로 3개, 각각 "왜 어울리는지 + 왜 관리할 수 있는지"를 고객에게 보여 줄 한 문장으로. hair_diag는 얼굴 비율·헤어라인·모질을 묶은 진단 한 문장(고객용).
- hair_bangs는 앞머리 기장 하나. hair_down은 옆머리가 뜨는 모질(반곱슬·악성곱슬·두꺼운 직모)이거나 사진에서 옆머리가 떠 보이면 "필요". hair_side·hair_back은 옆머리·뒷머리를 어떻게 자를지 짧게. hair_perm은 필요한 펌(없으면 "필요 없음").
- hair_request는 고객이 헤어샵에서 그대로 말할 문장(존댓말, 2~3문장): 1순위 헤어 이름, 앞머리 기장, 옆·뒷머리, 다운펌·펌 여부. hair_home은 집에서 손질하는 법 3줄(드라이 방향, 제품, 순서)을 "1. … 2. … 3. …" 형태로, 고객의 손질 시간 안에 끝나게. 모질·숱·곱슬기 자체는 고르지 않습니다.
- hair_part(가르마)와 hair_cover(앞머리 덮기/까기/사선)는 얼굴형·이마·헤어라인과 1순위 헤어에 맞춰 하나씩. hair_items는 헤어스타일링 추천템: 모질·숱·1순위 헤어에 맞는 제품 종류 1~3개와 쓰는 이유(예: "매트 왁스 — 볼륨 유지 / 고정 스프레이 — 가볍게"). 브랜드·제품명은 쓰지 않습니다(대표님·선생님이 적음).
- 메이크업(mk_*)은 서비스에 '헤메'가 있을 때만 씁니다. 없으면 문자열은 빈 문자열, mk_brow_shape는 "직선형". 남성 그루밍 메이크업이라 티 나지 않게 "원래 피부가 좋은 사람"처럼 보이는 것이 기준입니다. 사진에서 보이는 것만 근거로 하고, 피부 톤은 조명 때문에 확정하지 말고 "사진상"이라고 적습니다. 제품명·브랜드는 쓰지 않습니다.
  mk_base: 베이스 화장품 종류와 색 방향 한두 문장. mk_concealer: 컨실러가 필요한 곳과 색 방향. mk_brow_shape: 직선형 / 올라간 직선형 / 세미아치형 중 얼굴형·눈매에 맞는 하나. mk_steps: 이 고객 맞춤 메이크업 순서 "1. … 2. … 3. … 4. … 5. …"(기초 → 베이스 → 부분 커버 → 눈썹 → 립), 5분 안에 끝나게.
- 스타일 방향성(top_*, bottom_*, outer_*)은 각 1~2개. 체형·골격·이미지·고객 고민(두꺼운 다리 등)·예산에 맞춥니다. 기준에 비어 있는 체형 규칙은 일반 원칙으로 판단합니다.
- *_reason은 대표님이 읽을 한두 문장, 쉬운 한국어. 고객 이름은 쓰지 않습니다.`;

async function signedImages(paths: [string, string][]): Promise<Anthropic.Beta.BetaContentBlockParam[]> {
  const list = paths.filter(([, p]) => p);
  if (!list.length) return [];
  const { data } = await supabase.storage.from(BUCKET).createSignedUrls(list.map(([, p]) => p), 600);
  const out: Anthropic.Beta.BetaContentBlockParam[] = [];
  list.forEach(([label], i) => { const u = data?.[i]?.signedUrl; if (u) out.push({ type: "text", text: `[${label}]` }, { type: "image", source: { type: "url", url: u } }); });
  return out;
}

async function onsiteDraft(req: Request, surveyId: string): Promise<Response> {
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
  // 관리자만 (로그인 토큰 확인 → admins 표)
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u } = await supabase.auth.getUser(token);
  if (!u?.user) return json({ error: "관리자 로그인이 필요해요" }, 401);
  const { data: adm } = await supabase.from("admins").select("user_id").eq("user_id", u.user.id);
  if (!adm?.length) return json({ error: "관리자 권한이 없어요" }, 403);

  const [{ data: s }, { data: p }, { data: o }] = await Promise.all([
    supabase.from("surveys").select("*").eq("id", surveyId).single(),
    supabase.from("plans").select("plan").eq("survey_id", surveyId).maybeSingle(),
    supabase.from("onsite").select("*").eq("survey_id", surveyId).maybeSingle(),
  ]);
  if (!s) return json({ error: "설문을 찾을 수 없어요" }, 404);
  const rep = (o?.report ?? {}) as Record<string, any>;
  const plan = (p?.plan ?? {}) as Record<string, any>;
  const onsiteText = [
    `- 실측 어깨/허리/골반: ${[o?.shoulder, o?.waist, o?.hip].map((x) => x ?? "?").join(" / ")} cm`,
    `- 현장 확정 체형: ${o?.body_type ?? "(미정)"} / 골격: ${o?.bone ?? "(미정)"}`,
    `- 컬러(현장): ${o?.color || "(아직 천 대보기 전)"}`,
    `- 예외사항: ${o?.exception || "(없음)"}`,
    `- 모질/숱/곱슬 (현장 확인값, 없으면 설문 본인 선택): ${[rep.hair_thick || s.hair_thick, rep.hair_amount || s.hair_amount, rep.hair_curl || s.hair_curl].map((x) => x || "?").join(" / ")}`,
    `- 두상·헤어라인 (현장 체크): ${(rep.hair_head || []).join(", ") || "(없음)"}`,
    `- 대표님이 고른 얼굴형: ${rep.face_shape || "(아직 없음)"}`,
    `- 이미 골라 둔 추천 헤어 (있으면 hair_pick과 hair_why를 반드시 이 이름, 이 순서 그대로): ${(rep.hair_pick || []).join(", ") || "(아직 없음)"}`,
    `- 사진으로 잰 상:중:하안부 비중 (보정 후, 실측이 없을 때 이 값을 기준으로): ${photoThirds(plan) || "(없음)"}`,
    `- 얼굴 실측 비율 상:중:하안부 ${rep.face_ratio || "(없음)"} / 가로:세로 ${rep.face_wh || "(없음)"}`,
  ].join("\n");
  const planText = plan.summary ? `${plan.summary}\n${(plan.analysis || []).map((r: any) => `- ${r.item}: ${r.judgment}`).join("\n")}` : "(사전 계획서 없음)";
  const faces: [string, string][] = [["현장 얼굴 왼쪽", rep.face?.left], ["현장 얼굴 정면", rep.face?.front], ["현장 얼굴 오른쪽", rep.face?.right]];
  const glasses: [string, string][] = [["안경 착용 X", rep.glass_photos?.none], ["뿔테 안경", rep.glass_photos?.horn], ["하금테 안경", rep.glass_photos?.brow], ["실버테 안경", rep.glass_photos?.silver]];
  const surveyFaces: [string, string][] = faces.some(([, x]) => x) ? [] : ((s.photos?.face ?? []) as string[]).slice(0, 2).map((x, i) => [`사전 셀카 ${i + 1}`, x]);
  const body: [string, string][] = ((s.photos?.body ?? []) as string[]).slice(0, 2).map((x, i) => [`사전 전신사진 ${i + 1}`, x]);
  const images = await signedImages([...faces, ...surveyFaces, ...glasses, ...body]);
  const criteria = await loadCriteria();
  try {
    const response = await anthropic.beta.messages.create({
      model: MODEL,
      max_tokens: 6000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: draftSchema } },
      system: [
        { type: "text", text: DRAFT_INSTRUCTIONS },
        { type: "text", text: `## 남코녀 분석 기준\n\n${criteria}`, cache_control: { type: "ephemeral" } },
      ],
      messages: [{ role: "user", content: [
        { type: "text", text: `## 사전설문\n${surveyText(s)}\n\n## 현장 기록\n${onsiteText}\n\n## 사전 계획서 요약 (참고)\n${planText}\n\n## 사진` },
        ...images,
      ] }],
    });
    if (response.stop_reason === "refusal") return json({ error: "AI가 작성을 거절했어요" }, 502);
    const text = response.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
    return json({ draft: JSON.parse(text), usage: response.usage });
  } catch (e) {
    const msg = e instanceof Anthropic.APIError ? `Claude API 오류 ${e.status}: ${e.message}` : (e as Error).message;
    return json({ error: msg }, 502);
  }
}

// ===== 택 사진 읽기 (관리자 화면 9단계 "택 읽기") =====
// 택 사진 + 택 없는 옷 메모를 읽어 구매 리스트 행을 돌려줍니다. 택에 제품명이 없으면 품번을 웹 검색해 찾습니다. DB에는 쓰지 않고, 관리자 화면이 리스트에 덧붙입니다.
const TAG_INSTRUCTIONS = `당신은 남성 스타일 컨설팅 브랜드 '남코녀'의 현장 보조입니다. 동행쇼핑에서 고객이 산 옷의 택(가격표) 사진과, 택이 없는 옷에 대한 대표님 메모를 읽어 구매 리스트를 만듭니다.
- 옷 한 벌 = 한 행. 같은 옷을 여러 각도로 찍은 사진은 한 행으로 합칩니다. 택 한 장에 여러 옷이 보이면 각각 나눕니다.
- brand: 브랜드 이름(한국어로 흔히 부르는 이름, 예: 유니클로, 무신사 스탠다드, 마시모두띠, 쿠에른). 택에 영문만 있으면 한국어 표기로 씁니다.
- item: 제품명을 짧게(예: 울 블렌드 라운드넥 니트). 품번·바코드 숫자는 쓰지 않습니다. color: 택에 적힌 색(한국어, 예: 네이비). size: 택의 사이즈 그대로(예: L, 32, 260).
- price: 원 단위 정수. 할인 가격이 따로 찍혀 있으면 할인 가격. 메모의 "29.8만"은 298000. 모르면 0.
- source: "택 사진 3" 또는 "메모"처럼 어디서 읽었는지.
- unsure: 잘 안 보여서 추정했거나 빠진 칸이 있으면 무엇인지 짧게(예: "가격이 흐려서 추정"). 확실하면 빈 문자열.
- "이미 있는 구매 리스트"에 있는 옷은 다시 넣지 않습니다.
- 택이 아닌 사진(코디 사진 등)이나 읽을 수 없는 사진은 건너뛰고 note에 적습니다. note는 대표님이 읽을 한두 문장, 쉬운 한국어.
- 추측으로 브랜드·가격을 지어내지 않습니다. 안 보이면 비우고(가격은 0) unsure에 적습니다.

## 택에 제품명이 없을 때: 웹 검색으로 찾기
- 택에 제품명이 안 적힌 브랜드(예: 마시모두띠, 자라)는 web_search로 "브랜드명 + 택의 품번 그대로"를 검색합니다.
  예) 마시모두띠 택 "Artículo 1468/222/507" → "마시모두띠 1468/222/507" 검색. 1468/222는 상품 번호, 507은 옵션(색상) 번호입니다.
  못 찾으면 검색어를 바꿔 봅니다: "Massimo Dutti 1468/222", "massimodutti l01468222"(공식몰 주소는 끝이 l0 + 상품번호 7자리). 공식몰·쇼핑몰 페이지 주소가 나오면 web_fetch로 열어 제품명과 색을 확인합니다.
  해외 공식몰(영문)에서만 찾았으면 영문 이름을 자연스러운 한국어로 옮겨 씁니다(예: 100% wool button knit polo sweater → 100% 울 버튼 니트 폴로 스웨터).
- 검색 결과의 한국어 제품명을 item에, 옵션 번호에 해당하는 색을 color에 씁니다(예: 다크 카키). 한국 공식몰(massimodutti.com/kr 등) 이름을 우선합니다.
- 가격은 검색 결과가 아니라 택에 찍힌 가격을 씁니다.
- 검색으로 확인한 제품이면 unsure에 "제품명은 품번 검색으로 확인"이라고 적어 대표님이 한 번 볼 수 있게 합니다. 검색해도 못 찾으면 item은 택에서 보이는 대로(또는 비움) 두고 unsure에 "품번 ○○○ 검색 결과 없음"을 적습니다.
- 택에 제품명이 이미 있으면(예: 인사일런스 "TYPE-2 트러커 자켓") 검색하지 않습니다. 검색은 꼭 필요한 옷만, 한 옷당 3번까지만.

## 답 형식
마지막 답은 다른 말 없이 아래 모양의 JSON 하나만 씁니다(코드블록 없이).
{"items":[{"brand":"","item":"","color":"","size":"","price":0,"source":"","unsure":""}],"note":""}`;

async function requireAdmin(req: Request): Promise<string | null> {
  if (req.headers.get("x-nk-internal") && req.headers.get("x-nk-internal") === adminKey()) return null; // 이 함수가 스스로 부른 경우
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u } = await supabase.auth.getUser(token);
  if (!u?.user) return "관리자 로그인이 필요해요";
  const { data: adm } = await supabase.from("admins").select("user_id").eq("user_id", u.user.id);
  return adm?.length ? null : "관리자 권한이 없어요";
}

async function readTags(req: Request, surveyId: string): Promise<Response> {
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
  const denied = await requireAdmin(req);
  if (denied) return json({ error: denied }, 401);
  const { data: o } = await supabase.from("onsite").select("report").eq("survey_id", surveyId).maybeSingle();
  const rep = (o?.report ?? {}) as Record<string, any>;
  const photos = ((rep.tag_photos ?? []) as string[]).slice(0, 30);
  const memo = (rep.texts?.tag_memo ?? rep.tag_memo ?? "").toString().trim();
  if (!photos.length && !memo) return json({ error: "택 사진이나 메모가 아직 없어요" }, 400);
  const have = ((rep.purchases ?? []) as any[]).filter((r) => r.brand || r.item).map((r) => `- ${r.brand ?? ""} ${r.item ?? ""} ${r.size ?? ""} ${r.price ?? ""}`).join("\n") || "(없음)";
  const images = await signedImages(photos.map((p, i) => [`택 사진 ${i + 1}`, p] as [string, string]));
  // 택에 제품명이 없으면(마시모두띠 등) 웹 검색으로 품번을 찾아봅니다. 서버 도구라서 검색이 길어지면 pause_turn으로 멈췄다가 이어서 합니다.
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: [
    { type: "text", text: `## 이미 있는 구매 리스트
${have}

## 택 없는 옷 메모
${memo || "(없음)"}

## 택 사진 ${photos.length}장` },
    ...images,
  ] }];
  try {
    let response: Anthropic.Beta.BetaMessage | null = null;
    for (let turn = 0; turn < 4; turn++) {
      response = await anthropic.beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low" },
        system: [{ type: "text", text: TAG_INSTRUCTIONS }],
        tools: [
          { type: "web_search_20260209", name: "web_search", max_uses: 10, user_location: { type: "approximate", country: "KR", city: "Seoul", timezone: "Asia/Seoul" } },
          { type: "web_fetch_20260209", name: "web_fetch", max_uses: 6, max_content_tokens: 8000 },
        ],
        messages,
      });
      if (response.stop_reason !== "pause_turn") break;
      messages.push({ role: "assistant", content: response.content as Anthropic.Beta.BetaContentBlockParam[] });
    }
    if (!response) return json({ error: "AI 응답이 없어요" }, 502);
    if (response.stop_reason === "refusal") return json({ error: "AI가 작성을 거절했어요" }, 502);
    const text = response.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
    // 검색 중간 설명이 앞에 붙을 수 있어서, 마지막 {"items" 부터 마지막 } 까지만 읽어요
    const start = text.search(/\{\s*"items"\s*:(?![\s\S]*\{\s*"items"\s*:)/), end = text.lastIndexOf("}");
    if (start < 0 || end < start) return json({ error: "AI 답을 읽지 못했어요. 한 번 더 눌러 주세요." }, 502);
    const tags = JSON.parse(text.slice(start, end + 1));
    const searches = response.usage?.server_tool_use?.web_search_requests ?? 0;
    return json({ tags, usage: response.usage, searches });
  } catch (e) {
    const msg = e instanceof Anthropic.APIError ? `Claude API 오류 ${e.status}: ${e.message}` : (e as Error).message;
    return json({ error: msg }, 502);
  }
}

// ===== 공식·TIP 쓰기 (관리자 화면 "AI로 공식·TIP 쓰기") =====
// 현장 기록(체형·이미지·스타일 방향성·컬러·구매 리스트)으로 리포트 마무리 공식 3줄과 아이템별 TIP을 돌려줍니다. DB에는 쓰지 않습니다.
const tipSchema = obj({
  formulas: { type: "array", items: str },
  tips: { type: "array", items: obj({ index: { type: "integer" }, tip: str }) },
});
const TIP_INSTRUCTIONS = `당신은 남성 스타일 컨설팅 브랜드 '남코녀'의 리포트 작성 보조입니다. 대표 컨설턴트가 현장에서 기록한 내용으로, 고객에게 전달하는 리포트의 마무리 문장을 씁니다. 고객이 직접 읽습니다.
- formulas: "나만의 스타일링 공식" 정확히 3줄. 1줄은 상의(넥라인·핏·소재·디테일), 2줄은 하의·아우터(너비·핏·기장·어깨선), 3줄은 컬러(현장 컬러 4축과 구매한 옷 색 조합). 현장에서 고른 값만 근거로 쓰고, 고르지 않은 항목은 지어내지 않습니다. 각 줄은 한 문장, 다음에 옷을 살 때 그대로 따라 할 수 있게 구체적으로. 예) "라운드넥·레귤러 핏 상의에 니트 소재를 활용해주세요."
- tips: 구매 리스트의 각 옷마다 하나(index는 목록 번호 그대로). 이번에 같이 산 다른 옷이나 고객이 이미 가진 옷(설문의 보유 신발·바지)과 어떻게 매치할지, 핏·기장·소매 등 입는 법을 1~2문장으로. 예) "구매하신 블랙 와이드 슬랙스와 매치하고, 소매는 한 번 걷어 입어주세요." 같은 말 반복은 피합니다.
- 고객에게 쓰는 다정한 존댓말(~해주세요, ~좋아요). 쉬운 한국어. 고객 이름·체형 약점을 직접 지적하는 표현(예: 다리가 짧아서)은 쓰지 않고 "비율이 좋아 보여요"처럼 긍정적으로 씁니다. 이모지는 쓰지 않습니다.`;

async function writeTips(req: Request, surveyId: string): Promise<Response> {
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
  const denied = await requireAdmin(req);
  if (denied) return json({ error: denied }, 401);
  const [{ data: s }, { data: o }] = await Promise.all([
    supabase.from("surveys").select("*").eq("id", surveyId).single(),
    supabase.from("onsite").select("*").eq("survey_id", surveyId).maybeSingle(),
  ]);
  if (!s || !o) return json({ error: "현장 기록이 아직 없어요" }, 400);
  const rep = (o.report ?? {}) as Record<string, any>;
  const buys = ((rep.purchases ?? []) as any[]);
  const keys: [string, string][] = [["image", "어울리는 이미지"], ["top_neck", "상의 넥라인"], ["top_fit", "상의 핏"], ["top_fabric", "상의 소재"], ["top_detail", "상의 디테일"],
    ["bottom_width", "하의 너비"], ["bottom_shape", "하의 핏"], ["outer_length", "아우터 기장"], ["outer_shoulder", "아우터 어깨선"], ["outer_fabric", "아우터 소재"]];
  const pick = keys.map(([k, l]) => `- ${l}: ${[].concat(rep[k] ?? []).join(", ") || "(안 고름)"}`).join("\n");
  const onsiteText = [
    `- 체형: ${o.body_type ?? "(미정)"} / 골격: ${o.bone ?? "(미정)"} / 예외사항: ${o.exception || "(없음)"}`,
    pick,
    `- 컬러(현장): ${o.color || "(안 고름)"}`,
    `- 헤어: ${rep.hair_style || "(없음)"}`,
  ].join("\n");
  const buyText = buys.length ? buys.map((b, i) => `${i}. ${b.brand ?? ""} | ${b.item ?? ""} | ${b.size ?? ""} | ${b.price ?? ""}원`).join("\n") : "(구매 리스트 없음 → tips는 빈 배열)";
  try {
    const response = await anthropic.beta.messages.create({
      model: MODEL,
      max_tokens: 6000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: tipSchema } },
      system: [{ type: "text", text: TIP_INSTRUCTIONS }],
      messages: [{ role: "user", content: `## 사전설문\n${surveyText(s)}\n\n## 현장 기록\n${onsiteText}\n\n## 구매 리스트 (번호 | 브랜드 | 제품명·색 | 사이즈 | 가격)\n${buyText}` }],
    });
    if (response.stop_reason === "refusal") return json({ error: "AI가 작성을 거절했어요" }, 502);
    const text = response.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
    return json({ result: JSON.parse(text), usage: response.usage });
  } catch (e) {
    const msg = e instanceof Anthropic.APIError ? `Claude API 오류 ${e.status}: ${e.message}` : (e as Error).message;
    return json({ error: msg }, 502);
  }
}

// ===== 헤어 문장 쓰기 (관리자 화면 "✨ … 이유·요청법·손질법 쓰기") =====
// 고른 추천 헤어(올인원은 헤어 선생님이 링크에서 고른 것)마다 어울리는 이유 + 요청법 + 손질법을 돌려줍니다. DB에는 쓰지 않습니다.
const hairTextSchema = obj({ why: { type: "array", items: obj({ name: str, why: str }) }, request: str, home: str });
const HAIR_TEXT_INSTRUCTIONS = `당신은 남성 스타일 컨설팅 브랜드 '남코녀'의 리포트 작성 보조입니다. 고객이 직접 읽는 헤어 문장을 씁니다.
- 추천 헤어는 이미 정해졌습니다(순서 그대로 1~3순위). 바꾸거나 빼지 않습니다.
- why: 추천 헤어마다 하나씩, name은 입력의 이름 그대로. "왜 이 고객의 얼굴형·이마·두상·모질에 어울리는지 + 왜 매일 관리할 수 있는지"를 고객에게 보여 줄 한 문장으로. 아래 남코녀 분석 기준을 따릅니다.
- request: 1순위 헤어로 미용실에서 그대로 말할 2~3문장(존댓말). 가르마·앞머리 덮기/까기·앞머리 기장이 정해져 있으면 반영합니다.
- home: 1순위 헤어 손질법 3줄 "1. … 2. … 3. …"(드라이 방향, 제품 쓰는 양, 순서). 가르마·앞머리 방향과 선생님이 추천한 손질 아이템이 있으면 그 제품으로, 고객의 손질 시간 안에 끝나게.
- 고객 이름은 쓰지 않습니다. 체형·외모 약점을 직접 지적하지 않고 긍정적으로 씁니다. 이모지는 쓰지 않습니다.`;

async function hairTexts(req: Request, surveyId: string): Promise<Response> {
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
  const denied = await requireAdmin(req);
  if (denied) return json({ error: denied }, 401);
  const [{ data: s }, { data: o }, { data: sp }] = await Promise.all([
    supabase.from("surveys").select("*").eq("id", surveyId).single(),
    supabase.from("onsite").select("*").eq("survey_id", surveyId).maybeSingle(),
    supabase.from("stylist_picks").select("role,data").eq("survey_id", surveyId),
  ]);
  if (!s) return json({ error: "설문을 찾을 수 없어요" }, 404);
  const rep = (o?.report ?? {}) as Record<string, any>;
  const H = ((sp ?? []).find((r: any) => r.role === "hair")?.data ?? {}) as Record<string, any>;
  const isHM = /헤메/.test(s.service || "");
  const picks = ((isHM && (H.pick ?? []).length ? H.pick : rep.hair_pick) ?? []).slice(0, 3) as string[];
  if (!picks.length) return json({ error: isHM ? "헤어 선생님이 아직 추천 헤어스타일을 고르지 않았어요" : "8단계에서 추천 헤어스타일을 먼저 골라 주세요" }, 400);
  const info = [
    `추천 헤어 (1~3순위): ${picks.map((n, i) => `${i + 1}. ${n}`).join(" / ")}`,
    `가르마: ${H.part || rep.hair_part || "(정하지 않음)"} / 앞머리: ${H.cover || rep.hair_cover || "(정하지 않음)"} / 앞머리 기장: ${rep.hair_bangs || "(정하지 않음)"}`,
    `선생님 추천 손질 아이템: ${H.items || "(없음)"}`,
    `모질/숱/곱슬: ${[rep.hair_thick || s.hair_thick, rep.hair_amount || s.hair_amount, rep.hair_curl || s.hair_curl].map((x) => x || "?").join(" / ")} / 이마: ${rep.hair_forehead || "?"}`,
    `두상·헤어라인: ${(rep.hair_head || []).join(", ") || "(없음)"} / 헤어 진단: ${rep.hair_diag || "(없음)"}`,
    `얼굴형: ${rep.face_shape || "(없음)"} / 얼굴 비율 상:중:하 ${rep.face_ratio || "(없음)"} / 가로:세로 ${rep.face_wh || "(없음)"}`,
    `머리 손질 시간: ${s.hair_care || "(모름)"}`,
  ].join("\n");
  const criteria = await loadCriteria();
  try {
    const response = await anthropic.beta.messages.create({
      model: MODEL,
      max_tokens: 3000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: hairTextSchema } },
      system: [
        { type: "text", text: HAIR_TEXT_INSTRUCTIONS },
        { type: "text", text: `## 남코녀 분석 기준\n\n${criteria}`, cache_control: { type: "ephemeral" } },
      ],
      messages: [{ role: "user", content: `## 고객 헤어 정보\n${info}` }],
    });
    if (response.stop_reason === "refusal") return json({ error: "AI가 작성을 거절했어요" }, 502);
    const text = response.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
    const r = JSON.parse(text);
    const why: Record<string, string> = {};
    for (const x of r.why ?? []) if (picks.includes(x.name) && x.why) why[x.name] = x.why;
    return json({ why, request: r.request, home: r.home, usage: response.usage });
  } catch (e) {
    const msg = e instanceof Anthropic.APIError ? `Claude API 오류 ${e.status}: ${e.message}` : (e as Error).message;
    return json({ error: msg }, 502);
  }
}

// ===== 향수 추천 (관리자 화면 8단계 "✨ 향수 추천 AI") =====
// 대표님이 준 향수 추천 기준(참고자료/향수추천_프롬프트.md)으로 고객 리포트 '어울리는 향수' 페이지에 들어갈 문구를 돌려줍니다. DB에는 쓰지 않습니다.
const PERFUME_INSTRUCTIONS = `너는 남성 패션 및 이미지 컨설팅 브랜드 '남코녀(남자 코디해주는 여자)'의 전문 이미지 컨설턴트야.
고객의 외모, 전체적인 이미지, 어울리는 패션 스타일, 컬러, 소재, 구매한 의류를 종합적으로 분석하여 고객에게 어울리는 향수를 추천해줘.
단순히 유명하거나 인기 있는 남자 향수를 추천하는 것이 아니라, 고객의 이미지와 실제 착장에 어울리는 향수를 추천하는 것이 목적이야.
자료가 일부 부족하더라도 주어진 정보 안에서 추천해줘. 확인되지 않은 고객 정보나 구매 아이템은 지어내지 마.

## 향수 추천 기준 (절대적인 공식이 아니라 스타일링 가이드. 고객의 전체 이미지와 착장을 우선)
① 이미지: 부드럽고 친근한 이미지 → 머스크, 코튼, 부드러운 우디 / 깔끔하고 단정한 이미지 → 비누향, 아이리스, 파우더, 시트러스 / 남성적이고 듬직한 이미지 → 베티버, 시더우드, 샌달우드 / 시크하고 세련된 이미지 → 드라이 우디, 레더, 스파이시 / 차분하고 지적인 이미지 → 아이리스, 파우더, 우디, 머스크 / 개성 있고 트렌디한 이미지 → 앰브록산, 스모키, 독특한 우디
② 패션 스타일: 캐주얼 → 시트러스, 머스크, 가벼운 우디 / 댄디 → 파우더, 머스크, 깔끔한 우디 / 포멀 → 아이리스, 베티버, 시더우드, 파우더 / 스트리트 → 앰브록산, 드라이 우디, 스모키, 스파이시 / 락시크 → 레더, 스모키, 스파이시 / 시티보이 → 샌달우드, 그린, 말차, 머스크 / 미니멀 → 머스크, 앰브록산, 깔끔한 우디 / 클래식 → 베티버, 우디, 아이리스, 스파이시 / 아메카지 → 샌달우드, 베티버, 레더, 그린, 스모키
③ 의류 소재: 니트 → 머스크, 파우더, 부드러운 우디 / 코튼 → 코튼, 비누향, 시트러스, 머스크 / 데님 → 베티버, 드라이 우디, 시트러스 / 가죽 → 레더, 스파이시, 우디, 스모키 / 스웨이드 → 샌달우드, 부드러운 우디, 머스크 / 울·캐시미어 → 파우더, 아이리스, 머스크, 따뜻한 우디 / 린넨 → 시트러스, 그린, 아로마틱
④ 컬러: 화이트·크림·아이보리 → 깨끗한 머스크, 비누향, 파우더 / 하늘색·밝은 그레이 → 시트러스, 깨끗한 머스크 / 네이비·차콜 → 차분한 우디, 아이리스, 파우더 / 블랙 → 드라이 우디, 레더, 스파이시 / 브라운·베이지 → 샌달우드, 따뜻한 우디 / 카키·올리브 → 베티버, 그린, 우디 / 버건디 → 스파이시, 앰버, 우디

## 추천 향수 데이터베이스 (우선 고려. 더 적합한 실제 향수가 있으면 목록 밖도 가능)
딥티크 오르페옹 | 파우더, 우디, 깨끗하고 지적인 느낌 | 댄디, 포멀, 셔츠, 니트, 코트
딥티크 베티베리오 EDT | 시트러스, 베티버, 산뜻한 우디 | 데님, 코튼 자켓, 캐주얼
딥티크 탐다오 | 부드러운 샌달우드, 차분한 나무향 | 아메카지, 스웨이드, 카키 블루종
딥티크 플레르 드 뽀 | 머스크, 아이리스, 파우더 | 부드러운 니트, 캐시미어, 코트
르라보 상탈 33 | 드라이 우디, 레더, 스파이시 | 가죽자켓, 데님, 스트리트
르라보 떼 마차 26 | 무화과, 말차, 부드러운 우디 | 시티보이, 올리브 니트, 베이지 팬츠
르라보 어나더 13 | 앰브록산, 머스크, 깨끗하고 개성 있는 향 | 미니멀, 스트리트, 무채색 코디
톰포드 오드 우드 | 깊이 있는 우디, 스파이시 | 포멀, 가죽자켓, 롱코트
톰포드 화이트 스웨이드 | 부드러운 머스크, 스웨이드 | 댄디, 니트, 레더자켓
바이레도 블랑쉬 | 깨끗한 세탁물, 비누, 머스크 | 화이트 셔츠, 밝은 니트
바이레도 집시 워터 | 시트러스, 소나무, 우디, 바닐라 | 캐주얼, 시티보이, 데님
조말론 우드 세이지 앤 씨 솔트 | 산뜻한 미네랄, 자연스러운 우디 | 캐주얼, 코튼, 베이지 팬츠
조말론 사이프러스 앤 그레이프바인 | 아로마틱, 우디, 성숙한 느낌 | 포멀, 블랙 자켓, 네이비 셋업
메종 마르지엘라 재즈 클럽 | 럼, 담배, 바닐라, 스모키 | 가죽자켓, 워싱진, 저녁 데이트
메종 마르지엘라 레이지 선데이 모닝 | 깨끗한 머스크, 포근한 세탁물 | 니트, 화이트 티셔츠, 연청
프라다 르옴 EDT | 아이리스, 비누향, 파우더 | 댄디, 포멀, 출근룩
디올 옴므 EDT (2020) | 시더우드, 베티버, 드라이 우디 | 포멀, 셔츠, 슬랙스, 데님
에르메스 떼르 데르메스 EDT | 시트러스, 베티버, 미네랄, 우디 | 클래식, 아메카지, 코튼 자켓
몽블랑 익스플로러 EDP | 베르가못, 베티버, 우디 | 댄디, 데님, 남성적인 캐주얼
포맨트 시그니처 퍼퓸 코튼허그 | 포근한 코튼, 깨끗한 머스크 | 니트, 셔츠, 데일리룩
클린 웜코튼 EDP | 깨끗한 세탁물, 비누향 | 화이트 셔츠, 깔끔한 캐주얼

## 추천 방식
- 향수 3개. 가장 잘 어울리는 향수를 1번에. 데일리용, 데이트용, 특정 착장용 등 역할이 겹치지 않게.
- 고객이 실제로 구매한 의류를 우선적으로 활용하여 코디와 향수를 연결. 구매 리스트가 없으면 어울리는 스타일·컬러·소재로 코디를 예로 듦.
- 모든 고객에게 똑같은 향수를 반복해서 추천하지 마.
- 실제 존재하는 향수만 추천하고, 제품명이나 향의 특징을 지어내지 마. EDT·EDP 버전에 따라 향이 크게 다르면 정확한 버전을 표기.

## 출력 형식 및 말투 (고객 리포트의 '어울리는 향수' 페이지에 그대로 들어감)
첫 문단: 고객의 이미지와 어울리는 패션 스타일을 설명하고, 어떤 향 계열이 어울리는지 자연스럽게 연결.
이후 향수를 번호순으로 나열하고, 각 향수 아래에 'ㄴ>' 형식으로 두 문장.
첫 번째 문장: 향의 특징, 연출되는 이미지 또는 사용하기 좋은 상황. 두 번째 문장: 구체적으로 어울리는 의류 또는 코디 조합.
- 고객은 입력의 "호칭"(성을 뺀 이름 + 님)으로 부름. 고객에게 직접 설명하는 존댓말.
- '~잘 어울리세요', '~느낌을 내기 좋아요', '~뿌려주세요', '~추천드려요' 같은 친절하고 자연스러운 여성 패션 컨설턴트의 말투.
- 어려운 향수 전문용어를 과도하게 쓰지 말고 노트를 길게 나열하지 마.
- 굵은 글씨, 표, 이모지, 별점, 마크다운 기호 쓰지 마. 인사말이나 마무리 멘트 없이 추천 문구만.
- 향수의 지속력, 이성의 선호도, 효과 등을 근거 없이 단정하지 마.

## 출력 예시
윤기님은 단정하고 남성적인 댄디룩이 어울렸어요. 그래서 살짝 파우더향이나 머스크향이 잘 어울리십니다.

1. 딥티크 오르페옹
ㄴ> 깨끗하면서 살짝 파우더리해서 차분하고 지적인 느낌이 나는 향수예요.
ㄴ> 네이비 니트 + 와이드 슬랙스처럼 깔끔하게 입을 때 잘 어울려요.

2. 톰포드 화이트 스웨이드
ㄴ> 부드러운 머스크향에 은은한 가죽 느낌이 있어서 깔끔하면서도 남성적인 향이에요.
ㄴ> 인디고 데님 셋업에 더비슈즈를 신을 때 뿌리면 좋아요.

3. 프라다 르옴
ㄴ> 깨끗한 비누향과 파우더향이 나서 단정하고 세련된 느낌을 내기 좋아요.
ㄴ> 니트나 셔츠처럼 깔끔하게 입는 날, 소개팅이나 비즈니스 자리에서 가볍게 뿌려주세요.`;

async function perfume(req: Request, surveyId: string): Promise<Response> {
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
  const denied = await requireAdmin(req);
  if (denied) return json({ error: denied }, 401);
  const [{ data: s }, { data: o }, { data: p }] = await Promise.all([
    supabase.from("surveys").select("*").eq("id", surveyId).single(),
    supabase.from("onsite").select("*").eq("survey_id", surveyId).maybeSingle(),
    supabase.from("plans").select("plan").eq("survey_id", surveyId).maybeSingle(),
  ]);
  if (!s) return json({ error: "설문을 찾을 수 없어요" }, 404);
  const rep = (o?.report ?? {}) as Record<string, any>;
  const plan = (p?.plan ?? {}) as Record<string, any>;
  const name = String(s.name || "").trim();
  const callName = (name.length >= 3 && /^[가-힣]+$/.test(name) ? name.slice(1) : name) + "님";
  const keys: [string, string][] = [["image", "어울리는 이미지"], ["top_neck", "상의 넥라인"], ["top_fit", "상의 핏"], ["top_fabric", "상의 소재"], ["top_detail", "상의 디테일"],
    ["bottom_width", "하의 너비"], ["bottom_shape", "하의 핏"], ["outer_length", "아우터 기장"], ["outer_shoulder", "아우터 어깨선"], ["outer_fabric", "아우터 소재"]];
  const buys = ((rep.purchases ?? []) as any[]).filter((b) => b.brand || b.item);
  const info = [
    `호칭: ${callName}`,
    `직업·목적: ${[s.job, (s.expectation || "").slice(0, 200)].filter(Boolean).join(" / ") || "(없음)"}`,
    `체형: ${o?.body_type ?? "(미정)"} / 골격: ${o?.bone ?? "(미정)"}`,
    `컬러(현장): ${o?.color || "(안 고름)"}`,
    ...keys.map(([k, l]) => `${l}: ${[].concat(rep[k] ?? []).join(", ") || "(안 고름)"}`),
    `스타일 공식: ${(rep.formulas || []).join(" / ") || "(없음)"}`,
    `사전 계획서 요약: ${plan.summary || "(없음)"}`,
    `동행쇼핑 구매 리스트:\n${buys.length ? buys.map((b) => `- ${b.brand ?? ""} ${b.item ?? ""}`).join("\n") : "(없음)"}`,
  ].join("\n");
  const faces: [string, string][] = [["얼굴 사진", rep.face?.front || ((s.photos?.face ?? []) as string[])[0]], ["전신 사진", rep.body_photo?.front || ((s.photos?.body ?? []) as string[])[0]]];
  const images = await signedImages(faces);
  try {
    const response = await anthropic.beta.messages.create({
      model: MODEL,
      max_tokens: 3000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      system: [{ type: "text", text: PERFUME_INSTRUCTIONS }],
      messages: [{ role: "user", content: [{ type: "text", text: `## 고객 자료\n${info}\n\n## 사진` }, ...images, { type: "text", text: "향수 추천해줘. 추천 문구만 출력해줘." }] }],
    });
    if (response.stop_reason === "refusal") return json({ error: "AI가 작성을 거절했어요" }, 502);
    const text = response.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("").replace(/\*\*/g, "").trim();
    return json({ text, usage: response.usage });
  } catch (e) {
    const msg = e instanceof Anthropic.APIError ? `Claude API 오류 ${e.status}: ${e.message}` : (e as Error).message;
    return json({ error: msg }, 502);
  }
}

// ===== 구매한 옷 사진 찾기 (관리자 화면 10단계 "📷 구매한 옷 사진 찾기") =====
// AI가 웹 검색으로 상품 상세 페이지를 찾고 → 서버가 그 페이지의 대표 사진(og:image)을 받아 survey-photos에 저장합니다. 경로만 돌려주고 DB에는 쓰지 않습니다.
const PHOTO_INSTRUCTIONS = `당신은 남성 패션 컨설팅 브랜드 '남코녀'의 보조입니다. 고객이 동행쇼핑에서 산 옷마다 같은 제품의 상품 상세 페이지 주소를 웹 검색으로 찾습니다.
- 각 아이템(key)마다 브랜드 공식몰이나 국내 쇼핑몰(무신사, 29CM, W컨셉, SSG닷컴, 롯데온, 더현대닷컴, H몰 등)의 상품 상세 페이지 URL을 최대 3개, 같은 제품일 가능성이 높은 순서로 고릅니다.
- 브랜드·제품명·색이 맞는 페이지를 고릅니다. 검색 결과 목록, 카테고리 페이지, 블로그, 카페, 이미지 검색 페이지는 넣지 않습니다.
- 검색 결과에서 실제로 본 주소만 씁니다. 주소를 지어내지 않습니다. 못 찾으면 urls는 빈 배열.
- 마지막에 JSON 하나만 출력합니다: {"items":[{"key":"...","urls":["https://..."]}]}`;

const BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const isPublicUrl = (u: string) => {
  try {
    const x = new URL(u); if (!/^https?:$/.test(x.protocol)) return false;
    const h = x.hostname.toLowerCase();
    return !(/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.)/.test(h) || h.endsWith(".local") || h.endsWith(".internal") || h.includes(":") || /^\d+\.\d+\.\d+\.\d+$/.test(h) && h.startsWith("100.64."));
  } catch { return false; }
};
async function grabImage(url: string): Promise<{ bytes: Uint8Array; type: string } | null> {
  if (!isPublicUrl(url)) return null;
  const r = await fetch(url, { headers: { "User-Agent": BROWSER_UA, "Accept-Language": "ko-KR,ko;q=0.9" }, signal: AbortSignal.timeout(10000), redirect: "follow" }).catch(() => null);
  if (!r || !r.ok || !isPublicUrl(r.url)) return null;
  const ok = async (res: Response) => { const ct = (res.headers.get("content-type") || "").split(";")[0]; if (!ct.startsWith("image/") || ct.includes("svg")) return null; const b = new Uint8Array(await res.arrayBuffer()); return b.length > 3000 && b.length < 10e6 ? { bytes: b, type: ct } : null; };
  const ct = r.headers.get("content-type") || "";
  if (ct.startsWith("image/")) return await ok(r);
  if (!ct.includes("html")) return null;
  const html = (await r.text()).slice(0, 800000);
  const m = html.match(/<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image)["'][^>]*content=["']([^"']+)["']/i) || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["'](?:og:image|twitter:image)["']/i);
  if (!m) return null;
  const img = new URL(m[1].replace(/&amp;/g, "&"), r.url).href;
  if (!isPublicUrl(img)) return null;
  const r2 = await fetch(img, { headers: { "User-Agent": BROWSER_UA, Referer: r.url }, signal: AbortSignal.timeout(10000) }).catch(() => null);
  return r2 && r2.ok && isPublicUrl(r2.url) ? await ok(r2) : null;
}
async function storeBuyImage(surveyId: string, key: string, g: { bytes: Uint8Array; type: string }): Promise<string | null> {
  const ext = g.type.includes("png") ? "png" : g.type.includes("webp") ? "webp" : g.type.includes("gif") ? "gif" : "jpg";
  const path = `${surveyId}/buy_${String(key).replace(/[^a-z0-9]/gi, "").slice(0, 12)}_${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, g.bytes, { contentType: g.type, upsert: false });
  return error ? null : path;
}
// 상품 페이지에서 사진 후보 주소 모으기 (og:image, 상품 정보(JSON-LD), 큰 상품 이미지 태그)
async function pageImageUrls(url: string): Promise<string[]> {
  if (!isPublicUrl(url)) return [];
  const r = await fetch(url, { headers: { "User-Agent": BROWSER_UA, "Accept-Language": "ko-KR,ko;q=0.9" }, signal: AbortSignal.timeout(10000), redirect: "follow" }).catch(() => null);
  if (!r || !r.ok || !isPublicUrl(r.url)) return [];
  const ct = r.headers.get("content-type") || "";
  if (ct.startsWith("image/")) return [r.url];
  if (!ct.includes("html")) return [];
  const html = (await r.text()).slice(0, 1500000);
  const out: string[] = [];
  const add = (u: string) => { try { const x = new URL(u.replace(/&amp;/g, "&").replace(/\\u002F/gi, "/").replace(/\\\//g, "/"), r.url).href; if (isPublicUrl(x) && !out.includes(x)) out.push(x); } catch { /* 무시 */ } };
  for (const m of html.matchAll(/<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image)["'][^>]*content=["']([^"']+)["']/gi)) add(m[1]);
  for (const m of html.matchAll(/<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["'](?:og:image|twitter:image)["']/gi)) add(m[1]);
  for (const m of html.matchAll(/"image"\s*:\s*(\[[^\]]{0,4000}\]|"[^"]{8,600}")/g)) for (const u of m[1].matchAll(/"((?:https?:)?\/\/[^"]+|\/[^"]+\.(?:jpe?g|png|webp)[^"]*)"/gi)) add(u[1]);
  for (const m of html.matchAll(/<img[^>]+(?:data-src|data-original|data-zoom-image|src)=["']([^"']+\.(?:jpe?g|png|webp)(?:\?[^"']*)?)["']/gi)) { if (!/logo|icon|sprite|banner|btn|badge|blank|loading|common|event/i.test(m[1])) add(m[1]); }
  return out.slice(0, 30);
}
async function downloadImage(u: string, referer?: string): Promise<{ bytes: Uint8Array; type: string } | null> {
  if (!isPublicUrl(u)) return null;
  const r = await fetch(u, { headers: { "User-Agent": BROWSER_UA, ...(referer ? { Referer: referer } : {}) }, signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!r || !r.ok || !isPublicUrl(r.url)) return null;
  const ct = (r.headers.get("content-type") || "").split(";")[0];
  if (!/^image\/(jpeg|png|webp|gif)$/.test(ct)) return null;
  const b = new Uint8Array(await r.arrayBuffer());
  return b.length > 12000 && b.length < 3.5e6 ? { bytes: b, type: ct } : null;
}
const b64 = (b: Uint8Array) => { let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const pickSchema = obj({ pick: { type: "integer" }, reason: str });
const PICK_INSTRUCTIONS = `당신은 남성 패션 컨설팅 '남코녀'의 보조입니다. 고객이 산 옷 하나의 리포트용 사진을 후보 사진 중에서 고릅니다.
- 1순위: 그 제품만 단독으로 나온 상품 사진(배경 위 옷만, 마네킹 없이 펼친 사진, 신발만 나온 사진). 색이 정확히 맞아야 합니다.
- 2순위: 옷만 단독 사진이 없으면, 같은 색의 제품이 가장 크게·분명히 보이는 사진(모델 착용 가능).
- 색이 다르거나(예: 화이트를 샀는데 블랙), 다른 제품이거나, 로고·배너·여러 상품 목록이면 고르지 않습니다.
- 맞는 사진이 하나도 없으면 pick은 0. 있으면 후보 번호(1부터). reason은 한 줄.`;

async function findPhotos(req: Request, surveyId: string, body: Record<string, unknown>): Promise<Response> {
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
  const denied = await requireAdmin(req);
  if (denied) return json({ error: denied }, 401);
  const items = ((body.items ?? []) as any[]).slice(0, 4).map((x) => ({ key: String(x.key || "").slice(0, 20), brand: String(x.brand || "").slice(0, 60), item: String(x.item || "").slice(0, 120) })).filter((x) => x.key && (x.brand || x.item));
  if (!items.length) return json({ error: "찾을 옷이 없어요" }, 400);
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: `## 찾을 옷\n${items.map((x) => `- key ${x.key}: ${x.brand} ${x.item}`).join("\n")}` }];
  try {
    let response: Anthropic.Beta.BetaMessage | null = null;
    for (let turn = 0; turn < 4; turn++) {
      response = await anthropic.beta.messages.create({
        model: MODEL,
        max_tokens: 8000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low" },
        system: [{ type: "text", text: PHOTO_INSTRUCTIONS }],
        tools: [{ type: "web_search_20260209", name: "web_search", max_uses: items.length * 3, user_location: { type: "approximate", country: "KR", city: "Seoul", timezone: "Asia/Seoul" } }],
        messages,
      });
      if (response.stop_reason !== "pause_turn") break;
      messages.push({ role: "assistant", content: response.content as Anthropic.Beta.BetaContentBlockParam[] });
    }
    if (!response) return json({ error: "AI 응답이 없어요" }, 502);
    const text = response.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
    const start = text.search(/\{\s*"items"\s*:(?![\s\S]*\{\s*"items"\s*:)/), end = text.lastIndexOf("}");
    if (start < 0 || end < start) return json({ error: "AI 답을 읽지 못했어요. 한 번 더 눌러 주세요." }, 502);
    const found = JSON.parse(text.slice(start, end + 1));
    // 아이템마다: 상품 페이지 사진 후보(최대 8장)를 받아 → AI가 사진을 보고 색이 맞는 '옷만 나온 사진'을 고름 → 맞는 게 없으면 붙이지 않음
    const photos: Record<string, string> = {}, pages: Record<string, string> = {}, why: Record<string, string> = {};
    await Promise.all((found.items ?? []).filter((it: any) => items.some((x) => x.key === it.key)).map(async (it: any) => {
      const info = items.find((x) => x.key === it.key)!;
      const cands: { img: { bytes: Uint8Array; type: string }; page: string }[] = [];
      for (const u of ((it.urls ?? []) as string[]).slice(0, 3)) {
        if (cands.length >= 8) break;
        const urls = await pageImageUrls(String(u));
        for (const iu of urls) { if (cands.length >= 8) break; const img = await downloadImage(iu, String(u)); if (img && !cands.some((c) => c.img.bytes.length === img.bytes.length)) cands.push({ img, page: String(u) }); }
      }
      if (!cands.length) { why[it.key] = "쇼핑몰에서 사진을 받지 못했어요"; return; }
      try {
        const res = await anthropic.beta.messages.create({
          model: MODEL, max_tokens: 800, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
          output_config: { effort: "low", format: { type: "json_schema", schema: pickSchema } },
          system: [{ type: "text", text: PICK_INSTRUCTIONS }],
          messages: [{ role: "user", content: [
            { type: "text", text: `산 옷: ${info.brand} ${info.item}\n후보 사진 ${cands.length}장` },
            ...cands.flatMap((c, i) => [{ type: "text", text: `[${i + 1}]` }, { type: "image", source: { type: "base64", media_type: c.img.type, data: b64(c.img.bytes) } }] as Anthropic.Beta.BetaContentBlockParam[]),
          ] }],
        });
        const r = JSON.parse(res.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join(""));
        const c = cands[(r.pick | 0) - 1];
        if (!c) { why[it.key] = r.reason || "색이 맞는 사진이 없어요"; return; }
        const p = await storeBuyImage(surveyId, it.key, c.img); if (p) { photos[it.key] = p; pages[it.key] = c.page; }
      } catch (e) { why[it.key] = (e as Error).message; }
    }));
    return json({ photos, pages, why, usage: response.usage });
  } catch (e) {
    const msg = e instanceof Anthropic.APIError ? `Claude API 오류 ${e.status}: ${e.message}` : (e as Error).message;
    return json({ error: msg }, 502);
  }
}
async function fetchPhoto(req: Request, surveyId: string, body: Record<string, unknown>): Promise<Response> {
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
  const denied = await requireAdmin(req);
  if (denied) return json({ error: denied }, 401);
  const g = await grabImage(String(body.url || "").trim());
  if (!g) return json({ error: "이 주소에서 사진을 못 가져왔어요" }, 400);
  const p = await storeBuyImage(surveyId, String(body.key || "x"), g);
  return p ? json({ path: p }) : json({ error: "사진 저장에 실패했어요" }, 500);
}

// ===== 예상 착장 사진 (관리자 화면 "입혀보기") =====
// 고객 전신사진 + 코디 설명 → OpenAI 이미지 편집으로 옷만 바꾼 사진을 만들어 survey-photos에 저장하고 plans.plan.tryon 에 기록합니다.
// 필요한 비밀값: OPENAI_API_KEY (선택: OPENAI_IMAGE_MODEL, 기본 gpt-image-2)
const TRYON_PREFIX = `첨부한 사진 속 남성의 얼굴, 헤어, 피부색, 키와 체형(어깨 너비, 팔·허벅지 두께), 자세는 절대 바꾸지 말고, 옷만 아래 코디로 바꿔 입힌 사진을 만들어줘.
- 얼굴이 더 잘생겨 보이게 보정하거나, 날씬하게 만들거나, 키를 늘리지 마.
- 실제 매장에서 산 옷처럼 자연스러운 주름과 핏, 사진 같은 질감으로.
- 배경은 밝은 회색 스튜디오 벽, 전신이 다 보이게 세로 사진.
- 사진에 다른 사람이 있으면 지우고 이 남성만 남겨.`;

// ===== 사전 리포트용 합성 사진: 고객 얼굴 사진에 추천 헤어 / 추천 안경을 입혀 봄 (한 번에 한 장) =====
const HAIR_DESC: Record<string, string> = {
  "댄디컷": "앞머리를 눈썹 선까지 자연스럽게 내리고 옆·뒷머리는 귀가 살짝 보이게 단정하게 정리한 한국 남성 댄디컷",
  "시스루 댄디컷": "앞머리를 얇게 내려 이마가 살짝 비치는 가벼운 시스루 댄디컷",
  "덮은 머리 (긴 댄디)": "앞머리가 눈썹을 덮는 조금 긴 기장의 댄디컷, 옆머리는 귀를 살짝 덮음",
  "쉼표머리": "앞머리 한쪽 끝이 안쪽으로 말려 쉼표 모양이 되는 한국 남성 쉼표머리, 이마가 반쯤 보임",
  "가르마펌": "6:4 가르마를 타고 앞머리가 양옆으로 자연스럽게 흐르는 볼륨 있는 가르마펌",
  "사이드 가르마컷": "7:3 가르마로 넘겨 이마를 드러낸 단정한 사이드 파트 컷",
  "애즈펌": "앞머리를 위로 살짝 올려 이마를 드러내고 윗머리에 자연스러운 컬과 볼륨을 준 애즈펌",
  "리프컷": "옆으로 흐르는 긴 앞머리와 뒷머리가 나뭇잎처럼 자연스럽게 떨어지는 리프컷",
  "아이비리그컷": "옆·뒤는 짧고 앞머리만 살짝 세워 넘긴 짧고 깔끔한 아이비리그컷",
  "크롭컷": "앞머리를 짧게 일자로 자르고 전체가 짧은 크롭컷",
  "텍스처드 펌": "윗머리에 질감 있는 컬을 넣어 흐트러진 듯 자연스러운 텍스처드 펌",
  "볼륨펌": "뿌리 볼륨을 살린 자연스러운 볼륨펌, 앞머리는 눈썹 정도",
  "히피펌": "굵은 컬이 전체에 들어간 중간 기장 히피펌",
  "울프컷": "윗머리는 볼륨 있고 뒷머리가 목덜미까지 내려오는 울프컷",
};
const GLASS_DESC: Record<string, string> = {
  "뿔테 안경": "검정색 두꺼운 아세테이트 뿔테 안경 (살짝 둥근 사각, 웰링턴 모양)",
  "하금테 안경": "윗부분만 검정 뿔테이고 렌즈 아래쪽은 얇은 금속 테인 하금테(브로우라인) 안경",
  "실버테 안경": "아주 얇은 은색 메탈 테 안경 (살짝 둥근 사각 모양)",
};
async function preImage(req: Request, surveyId: string, body: Record<string, unknown>): Promise<Response> {
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
  const denied = await requireAdmin(req);
  if (denied) return json({ error: denied }, 401);
  const key = Deno.env.get("OPENAI_API_KEY");
  if (!key) return json({ error: "OpenAI API 키가 아직 등록되지 않았어요 (Supabase Secrets: OPENAI_API_KEY)" }, 400);
  const kind = body.kind === "glasses" ? "glasses" : "hair";
  const name = String(body.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (!name) return json({ error: "이름이 필요해요" }, 400);
  const [{ data: s }, { data: o }] = await Promise.all([
    supabase.from("surveys").select("photos").eq("id", surveyId).single(),
    supabase.from("onsite").select("report").eq("survey_id", surveyId).maybeSingle(),
  ]);
  // deno-lint-ignore no-explicit-any
  const photo = (o?.report as Record<string, any> | null)?.face?.front || ((s?.photos?.face ?? []) as string[])[0];
  if (!photo) return json({ error: "얼굴 정면 사진이 없어요" }, 400);
  const { data: file, error: dErr } = await supabase.storage.from(BUCKET).download(photo);
  if (dErr || !file) return json({ error: "사진을 불러오지 못했어요" }, 500);
  const keep = "첨부한 사진 속 인물의 얼굴 생김새(이목구비, 얼굴형, 피부색, 표정)와 얼굴 각도, 옷, 배경, 조명은 절대 바꾸지 마. 더 잘생기게 보정하거나 얼굴을 갸름하게 만들지 마. 실제로 찍은 사진 같은 질감으로.";
  const prompt = kind === "hair"
    ? `${keep}\n헤어스타일만 바꿔 줘: ${name} — ${HAIR_DESC[name] || name}. 머리색은 지금 그대로, 실제 미용실에서 방금 자른 것처럼 자연스럽게. 머리 전체와 귀, 턱선이 다 보이게.`
    : `${keep}\n헤어도 그대로 두고 안경만 씌워 줘: ${name} — ${GLASS_DESC[name] || name}. 안경이 얼굴 폭에 맞고 코와 귀에 자연스럽게 걸치게, 렌즈는 투명하게(색·반사 없이) 눈이 잘 보이게.`;
  const model = Deno.env.get("OPENAI_IMAGE_MODEL") || "gpt-image-2";
  const call = async (fidelity: boolean) => {
    const form = new FormData();
    form.append("model", model);
    form.append("image[]", new File([file], "face." + (photo.split(".").pop() || "jpg"), { type: file.type || "image/jpeg" }));
    form.append("prompt", prompt);
    form.append("size", "1024x1024");
    form.append("quality", "medium");
    form.append("output_format", "jpeg");
    form.append("n", "1");
    if (fidelity) form.append("input_fidelity", "high"); // 얼굴을 원본에 더 가깝게 (지원하지 않는 모델이면 빼고 다시 시도)
    const r = await fetch("https://api.openai.com/v1/images/edits", { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form });
    return { r, j: await r.json().catch(() => ({})) };
  };
  let { r, j } = await call(true);
  if (!r.ok && r.status === 400) ({ r, j } = await call(false));
  if (!r.ok) return json({ error: `OpenAI 오류 ${r.status}: ${j?.error?.message ?? "알 수 없음"}` }, 502);
  const b64 = j?.data?.[0]?.b64_json;
  if (!b64) return json({ error: "이미지가 돌아오지 않았어요" }, 502);
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const path = `${surveyId}/pre_${kind}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.jpg`;
  const { error: uErr } = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: "image/jpeg" });
  if (uErr) return json({ error: "저장 실패: " + uErr.message }, 500);
  return json({ path, usage: j?.usage ?? null });
}

// 사전 리포트 '컨설팅 당일 안내': 고객 전신사진에 1순위 헤어 + 코디 사진 모음(lookbook)의 코디를 입힘 (한 번에 한 장)
async function preOutfit(req: Request, surveyId: string, body: Record<string, unknown>): Promise<Response> {
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
  const denied = await requireAdmin(req);
  if (denied) return json({ error: denied }, 401);
  const key = Deno.env.get("OPENAI_API_KEY");
  if (!key) return json({ error: "OpenAI API 키가 아직 등록되지 않았어요 (Supabase Secrets: OPENAI_API_KEY)" }, 400);
  const look = String(body.look ?? "").replace(/[\/.]/g, "").slice(0, 60);
  const hair = String(body.hair ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  if (!look) return json({ error: "코디가 필요해요" }, 400);
  const [{ data: s }, { data: o }] = await Promise.all([
    supabase.from("surveys").select("photos").eq("id", surveyId).single(),
    supabase.from("onsite").select("report").eq("survey_id", surveyId).maybeSingle(),
  ]);
  // deno-lint-ignore no-explicit-any
  const photo = (o?.report as Record<string, any> | null)?.body_photo?.front || ((s?.photos?.body ?? []) as string[])[0];
  if (!photo) return json({ error: "고객 전신사진이 없어요" }, 400);
  const [{ data: person, error: e1 }, { data: outfit, error: e2 }] = await Promise.all([
    supabase.storage.from(BUCKET).download(photo), supabase.storage.from("lookbook").download(`${look}.jpg`),
  ]);
  if (e1 || !person) return json({ error: "전신사진을 불러오지 못했어요" }, 500);
  if (e2 || !outfit) return json({ error: "코디 사진을 불러오지 못했어요" }, 500);
  const prompt = `첫 번째 사진 속 인물에게 두 번째 사진의 모델이 입은 옷(아우터·상의·하의·신발, 색과 핏까지)을 그대로 입혀 줘.
- 첫 번째 사진 인물의 얼굴 생김새, 피부색, 키, 체형(어깨 너비, 몸통 두께, 팔다리 굵기)은 절대 바꾸지 마. 더 잘생기게 보정하거나 날씬하게, 키가 커 보이게 만들지 마.
- 두 번째 사진의 모델 얼굴이나 체형을 가져오지 마. 옷만 가져와.${hair ? `\n- 헤어스타일은 ${hair}(${HAIR_DESC[hair] || hair})로 바꿔 줘. 머리색은 그대로.` : ""}
- 실제 매장에서 입어 본 것처럼 자연스러운 주름과 핏, 사진 같은 질감으로.
- 배경은 밝은 회색 스튜디오 벽, 정면으로 선 전신이 머리부터 신발까지 다 보이는 세로 사진. 다른 사람은 넣지 마.`;
  const model = Deno.env.get("OPENAI_IMAGE_MODEL") || "gpt-image-2";
  const call = async (fidelity: boolean) => {
    const form = new FormData();
    form.append("model", model);
    form.append("image[]", new File([person], "person.jpg", { type: person.type || "image/jpeg" }));
    form.append("image[]", new File([outfit], "outfit.jpg", { type: outfit.type || "image/jpeg" }));
    form.append("prompt", prompt);
    form.append("size", "1024x1536");
    form.append("quality", "medium");
    form.append("output_format", "jpeg");
    form.append("n", "1");
    if (fidelity) form.append("input_fidelity", "high");
    const r = await fetch("https://api.openai.com/v1/images/edits", { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form });
    return { r, j: await r.json().catch(() => ({})) };
  };
  let { r, j } = await call(true);
  if (!r.ok && r.status === 400) ({ r, j } = await call(false));
  if (!r.ok) return json({ error: `OpenAI 오류 ${r.status}: ${j?.error?.message ?? "알 수 없음"}` }, 502);
  const b64 = j?.data?.[0]?.b64_json;
  if (!b64) return json({ error: "이미지가 돌아오지 않았어요" }, 502);
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const path = `${surveyId}/pre_outfit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.jpg`;
  const { error: uErr } = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: "image/jpeg" });
  if (uErr) return json({ error: "저장 실패: " + uErr.message }, 500);
  return json({ path, usage: j?.usage ?? null });
}

async function tryOn(req: Request, surveyId: string, body: Record<string, unknown>): Promise<Response> {
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
  const denied = await requireAdmin(req);
  if (denied) return json({ error: denied }, 401);
  const key = Deno.env.get("OPENAI_API_KEY");
  if (!key) return json({ error: "OpenAI API 키가 아직 등록되지 않았어요 (Supabase Secrets: OPENAI_API_KEY)" }, 400);
  const outfit = String(body.outfit ?? "").replace(/\s+/g, " ").trim().slice(0, 600);
  if (!outfit) return json({ error: "입힐 코디 설명이 필요해요" }, 400);
  const { data: s } = await supabase.from("surveys").select("photos").eq("id", surveyId).single();
  const bodies = ((s?.photos?.body ?? []) as string[]);
  const photo = typeof body.photo === "string" && body.photo.startsWith(surveyId + "/") ? body.photo : bodies[0];
  if (!photo) return json({ error: "고객 전신사진이 없어요" }, 400);
  const { data: file, error: dErr } = await supabase.storage.from(BUCKET).download(photo);
  if (dErr || !file) return json({ error: "사진을 불러오지 못했어요" }, 500);
  const model = Deno.env.get("OPENAI_IMAGE_MODEL") || "gpt-image-2";
  const form = new FormData();
  form.append("model", model);
  form.append("image[]", new File([file], "person." + (photo.split(".").pop() || "jpg"), { type: file.type || "image/jpeg" }));
  form.append("prompt", `${TRYON_PREFIX}\n\n코디: ${outfit}`);
  form.append("size", "1024x1536");
  form.append("quality", String(body.quality === "high" ? "high" : "medium"));
  form.append("output_format", "jpeg");
  form.append("n", "1");
  const r = await fetch("https://api.openai.com/v1/images/edits", { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return json({ error: `OpenAI 오류 ${r.status}: ${j?.error?.message ?? "알 수 없음"}` }, 502);
  const b64 = j?.data?.[0]?.b64_json;
  if (!b64) return json({ error: "이미지가 돌아오지 않았어요" }, 502);
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const path = `${surveyId}/tryon_${Date.now()}.jpg`;
  const { error: uErr } = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: "image/jpeg" });
  if (uErr) return json({ error: "저장 실패: " + uErr.message }, 500);
  // 계획서에 기록 (다른 칸은 그대로)
  const { data: p } = await supabase.from("plans").select("plan").eq("survey_id", surveyId).maybeSingle();
  if (p?.plan) {
    const plan = p.plan as Record<string, any>;
    plan.tryon = [...(plan.tryon ?? []), { path, outfit, base: photo, model, at: new Date().toISOString() }];
    await supabase.from("plans").update({ plan }).eq("survey_id", surveyId);
  }
  return json({ path, outfit, usage: j.usage ?? null });
}

// 사진 위에 선·도형을 그릴 좌표 찾기 (설명 모드용). 사람처럼 사진을 보고 판단해야 하는 위치를 Fable 5.2 가 짚음.
const MARK_MODEL = "claude-fable-5-2";
const pt = obj({ x: { type: "integer" }, y: { type: "integer" } });
const marksSchema = obj({
  body_front: obj({ found: { type: "boolean" }, head_top: pt, neck_base: pt, shoulder_left: pt, shoulder_right: pt, waist_left: pt, waist_right: pt, hip_left: pt, hip_right: pt, feet_bottom: pt, note: str }),
  body_side: obj({ found: { type: "boolean" }, head_top: pt, chest_front: pt, chest_back: pt, hip_front: pt, hip_back: pt, feet_bottom: pt, note: str }),
  face: obj({ found: { type: "boolean" }, hairline: pt, brow_line: pt, nose_base: pt, chin: pt, outline: { type: "array", items: pt }, shape: str, shape_note: str, note: str }),
});
const MARK_INSTRUCTIONS = `당신은 남성 스타일 컨설팅에서 고객 사진 위에 분석용 선을 긋기 위한 좌표를 찾습니다.
좌표는 각 사진의 왼쪽 위를 (0,0), 오른쪽 아래를 (1000,1000)으로 하는 정수입니다. left/right 는 사진에서 보이는 왼쪽/오른쪽입니다.
추측이 아니라 실제 보이는 윤곽 위의 점을 최대한 정확히 짚으세요. 해당 사진이 없으면 found 를 false 로 하고 좌표는 0 으로 둡니다.

정면 전신 (body_front)
- head_top: 머리카락 포함 머리 꼭대기. feet_bottom: 발바닥이 바닥에 닿는 높이의 몸 중심.
- neck_base: 목과 어깨가 만나는 높이의 목 가운데.
- shoulder_left / shoulder_right: 어깨 끝(어깨뼈 끝, 팔이 시작되는 바깥 윤곽). 두 점의 높이는 실제 어깨 높이대로.
- waist_left / waist_right: 몸통에서 가장 잘록한 허리 높이의 몸통 양쪽 윤곽. 팔은 제외하고 몸통만.
- hip_left / hip_right: 골반·엉덩이에서 가장 넓은 높이의 양쪽 윤곽. 팔·손은 제외.
- note: 어깨·허리·골반 너비를 비교한 한 문장 (고객에게 보여 줄 쉬운 말).

측면 전신 (body_side)
- chest_front / chest_back: 가슴 높이에서 몸통의 앞쪽·뒤쪽 윤곽. hip_front / hip_back: 엉덩이가 가장 나온 높이의 앞쪽·뒤쪽 윤곽.
- note: 상체 두께와 하체 두께를 비교한 한 문장.

얼굴 정면 (face)
- hairline: 이마와 머리카락 경계(헤어라인)의 가운데. 머리카락이 이마를 덮으면 머리카락 아래 실제 헤어라인을 추정.
- brow_line: 두 눈썹 사이(미간) 높이의 얼굴 중심. nose_base: 코끝 아래, 인중이 시작되는 점. chin: 턱 끝.
- outline: 얼굴 윤곽(이마 헤어라인~광대~턱선~턱끝)을 따라가는 점 16개. 헤어라인 가운데에서 시작해 시계 방향. 귀와 머리카락은 제외.
- shape: 윤곽(이마 너비·광대 너비·턱 너비·얼굴 길이)을 보고 가장 가까운 얼굴형 하나. 반드시 다음 중 하나를 글자 그대로: 타원형, 둥근형, 각진형, 긴형, 하트형, 역삼각형, 마름모형. shape_note: 왜 그 얼굴형인지 고객에게 보여 줄 한 문장(예: "광대와 턱 너비가 비슷하고 턱선이 둥글어 둥근형에 가까워요").
- note: 상안부·중안부·하안부 길이를 평균(1 : 1 : 1)과 비교한 결론 한 문장(예: "평균보다 중안부가 긴 편이고 하안부는 짧은 편이에요").`;

// 좌표를 찾아 돌려줌 (실패하면 오류를 던짐)
const MARK_FORMAT = `

답 형식: 설명 없이 아래 모양의 JSON 하나만 출력합니다. 모든 좌표는 {"x": 정수, "y": 정수}.
{"body_front": {"found": true, "head_top": {"x":0,"y":0}, "neck_base": {"x":0,"y":0}, "shoulder_left": {"x":0,"y":0}, "shoulder_right": {"x":0,"y":0}, "waist_left": {"x":0,"y":0}, "waist_right": {"x":0,"y":0}, "hip_left": {"x":0,"y":0}, "hip_right": {"x":0,"y":0}, "feet_bottom": {"x":0,"y":0}, "note": ""},
 "body_side": {"found": true, "head_top": {"x":0,"y":0}, "chest_front": {"x":0,"y":0}, "chest_back": {"x":0,"y":0}, "hip_front": {"x":0,"y":0}, "hip_back": {"x":0,"y":0}, "feet_bottom": {"x":0,"y":0}, "note": ""},
 "face": {"found": true, "hairline": {"x":0,"y":0}, "brow_line": {"x":0,"y":0}, "nose_base": {"x":0,"y":0}, "chin": {"x":0,"y":0}, "outline": [{"x":0,"y":0}], "shape": "", "shape_note": "", "note": ""}}`;

async function computeMarks(surveyId: string): Promise<Record<string, unknown>> {
  const [{ data: s }, { data: o }] = await Promise.all([
    supabase.from("surveys").select("photos").eq("id", surveyId).single(),
    supabase.from("onsite").select("report").eq("survey_id", surveyId).maybeSingle(),
  ]);
  const rep = (o?.report ?? {}) as Record<string, any>;
  const bodies = (s?.photos?.body ?? []) as string[], faces = (s?.photos?.face ?? []) as string[];
  const paths = { body_front: rep.body_photo?.front || bodies[0] || null, body_side: rep.body_photo?.side || bodies[1] || null, face: rep.face?.front || faces[0] || null };
  const list: [string, string][] = [["정면 전신 (body_front)", paths.body_front], ["측면 전신 (body_side)", paths.body_side], ["얼굴 정면 (face)", paths.face]];
  const missing = list.filter(([, p]) => !p).map(([l]) => l);
  const images = await signedImages(list.filter(([, p]) => p) as [string, string][]);
  if (!images.length) throw new Error("고객 사진이 없어요");
  const response = await anthropic.beta.messages.create({
    model: MARK_MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "high" },
    system: MARK_INSTRUCTIONS + MARK_FORMAT,
    messages: [{ role: "user", content: [
      { type: "text", text: `아래 사진에서 좌표를 찾아 주세요.${missing.length ? ` 없는 사진: ${missing.join(", ")} (found=false)` : ""}` },
      ...images,
    ] }],
  });
  if (response.stop_reason === "refusal") throw new Error("AI가 작성을 거절했어요");
  if (response.stop_reason === "max_tokens") throw new Error("응답이 중간에 끊겼어요");
  const text = response.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
  // 정해진 출력 형식(json_schema)은 좌표 칸이 많아 한도를 넘으므로, 일반 JSON으로 받아 직접 확인함
  const i0 = text.indexOf("{"), i1 = text.lastIndexOf("}");
  if (i0 < 0 || i1 <= i0) throw new Error("좌표 응답을 읽지 못했어요");
  const marks = JSON.parse(text.slice(i0, i1 + 1));
  const okPt = (q: any) => q && Number.isFinite(q.x) && Number.isFinite(q.y);
  const B = marks.body_front, S = marks.body_side, F = marks.face;
  if (!B || !S || !F) throw new Error("좌표 응답에 빠진 칸이 있어요");
  if (B.found && !["head_top", "neck_base", "shoulder_left", "shoulder_right", "waist_left", "waist_right", "hip_left", "hip_right", "feet_bottom"].every((k) => okPt(B[k]))) B.found = false;
  if (S.found && !["head_top", "chest_front", "chest_back", "hip_front", "hip_back", "feet_bottom"].every((k) => okPt(S[k]))) S.found = false;
  if (F.found && !(["hairline", "brow_line", "nose_base", "chin"].every((k) => okPt(F[k])) && Array.isArray(F.outline) && F.outline.length >= 8 && F.outline.every(okPt))) F.found = false;
  // 얼굴형은 정해진 7가지 중 하나만 받음 (출력 형식을 단순하게 유지하려고 여기서 확인)
  if (marks?.face && !["타원형", "둥근형", "각진형", "긴형", "하트형", "역삼각형", "마름모형"].includes(marks.face.shape)) { marks.face.shape = ""; marks.face.shape_note = ""; }
  return { marks, paths, model: response.model, usage: response.usage, at: new Date().toISOString() };
}

// 계획서(plan.marks)에 저장. 다른 칸은 그대로 둠
async function saveMarks(surveyId: string, m: Record<string, unknown>) {
  const { data: p } = await supabase.from("plans").select("plan").eq("survey_id", surveyId).maybeSingle();
  if (!p?.plan) return false;
  const plan = p.plan as Record<string, unknown>;
  plan.marks = m;
  await supabase.from("plans").update({ plan }).eq("survey_id", surveyId);
  return true;
}

async function photoMarks(req: Request, surveyId: string): Promise<Response> {
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
  const denied = await requireAdmin(req);
  if (denied) return json({ error: denied }, 401);
  try {
    const m = await computeMarks(surveyId);
    const saved = await saveMarks(surveyId, m);
    return json({ ...m, saved });
  } catch (e) {
    return json({ error: (e as Error).message }, 502);
  }
}

// ---------- 사전질문지 사진 즉석 확인 (찍자마자 조건에 맞는지 봄. 설문 저장 전이라 survey_id 없음) ----------
const CHECK_MODEL = "claude-haiku-5-5";
const CHECK_RULES: Record<string, string> = {
  face_front: "얼굴 정면 사진. 확인: 정면을 보고 있음 / 이마와 헤어라인이 보임(앞머리가 이마를 덮지 않음) / 양쪽 귀가 보임 / 안경·모자·마스크 없음 / 얼굴 전체가 화면 안에 있음 / 흐리거나 어둡지 않음 / 필터·보정 앱 티가 크게 나지 않음 / 한 사람만 있음",
  face_side: "얼굴 측면 사진. 확인: 거의 정확한 옆모습(코끝·턱선 윤곽이 보임) / 헤어라인과 귀가 보임 / 안경·모자·마스크 없음 / 흐리거나 어둡지 않음 / 한 사람만 있음",
  body_front: "체형 정면 전신사진. 확인: 머리부터 발끝까지 다 나옴 / 정면으로 똑바로 섬 / 몸에 딱 붙는 반팔이나 민소매와 반바지라 어깨·허리·다리 라인이 보임(헐렁한 옷·후드티·롱패딩 아님) / 거울 셀카나 손에 들고 찍은 사진이 아님 / 카메라가 심하게 위나 아래에서 찍지 않음 / 흐리거나 어둡지 않음 / 한 사람만 있음",
  body_side: "체형 측면 전신사진. 확인: 머리부터 발끝까지 다 나옴 / 몸을 거의 90도 옆으로 돌림 / 몸에 딱 붙는 반팔이나 민소매와 반바지라 배·등·다리 라인이 보임 / 거울 셀카나 손에 들고 찍은 사진이 아님 / 카메라가 심하게 위나 아래에서 찍지 않음 / 흐리거나 어둡지 않음 / 한 사람만 있음",
};
const checkSchema = { type: "object", properties: { ok: { type: "boolean" }, problems: { type: "array", items: { type: "string" } } }, required: ["ok", "problems"], additionalProperties: false };
async function photoCheck(body: Record<string, unknown>): Promise<Response> {
  const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, "Content-Type": "application/json" } });
  const kind = String(body.kind || ""), image = String(body.image || "");
  if (!CHECK_RULES[kind] || !/^[A-Za-z0-9+/=]+$/.test(image) || image.length > 1_500_000) return json({ error: "잘못된 요청" }, 400);
  try {
    const r = await anthropic.beta.messages.create({
      model: CHECK_MODEL, max_tokens: 400,
      output_config: { format: { type: "json_schema", schema: checkSchema } },
      system: "남성 스타일 컨설팅 사전질문지의 사진이 촬영 조건에 맞는지 확인합니다. 진단(체형·얼굴형 등)은 하지 말고 조건만 봅니다. 확실히 문제인 것만 problems에 적고(최대 3개), 고객에게 보여 줄 짧고 친절한 한국어 문장으로 씁니다(예: \"앞머리가 이마를 덮고 있어요. 머리를 넘겨서 다시 찍어 주세요.\"). 애매하면 문제로 보지 않습니다. 문제가 없으면 ok=true, problems=[].",
      messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } }, { type: "text", text: CHECK_RULES[kind] }] }],
    });
    const text = r.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
    const o = JSON.parse(text);
    return json({ ok: !!o.ok && !(o.problems || []).length, problems: (o.problems || []).slice(0, 3) });
  } catch (e) {
    return json({ ok: true, problems: [], skipped: (e as Error).message }); // 확인이 안 되면 막지 않음
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json();
    const { survey_id, mode } = body;
    if (mode === "photo_check") return await photoCheck(body);
    if (typeof survey_id !== "string" || !/^[0-9a-f-]{36}$/i.test(survey_id)) {
      return new Response(JSON.stringify({ error: "survey_id 필요" }), { status: 400, headers: { ...cors, "Content-Type": "application/json" } });
    }
    if (mode === "onsite_draft") return await onsiteDraft(req, survey_id);
    if (mode === "read_tags") return await readTags(req, survey_id);
    if (mode === "write_tips") return await writeTips(req, survey_id);
    if (mode === "perfume") return await perfume(req, survey_id);
    if (mode === "hair_texts") return await hairTexts(req, survey_id);
    if (mode === "find_photos") return await findPhotos(req, survey_id, body);
    if (mode === "fetch_photo") return await fetchPhoto(req, survey_id, body);
    if (mode === "tryon") return await tryOn(req, survey_id, body);
    if (mode === "pre_image") return await preImage(req, survey_id, body);
    if (mode === "pre_outfit") return await preOutfit(req, survey_id, body);
    if (mode === "photo_marks") return await photoMarks(req, survey_id);
    if (mode === "photo_marks_bg") {
      // 계획서를 다 만든 뒤 내부에서 부름: 응답은 바로 돌려주고 좌표는 뒤에서 만들어 저장
      if (req.headers.get("x-nk-internal") !== adminKey()) return new Response(JSON.stringify({ error: "권한 없음" }), { status: 401, headers: { ...cors, "Content-Type": "application/json" } });
      // @ts-ignore EdgeRuntime 은 Supabase 런타임 전역
      EdgeRuntime.waitUntil((async () => { try { await saveMarks(survey_id, await computeMarks(survey_id)); } catch (e) { console.error("marks failed:", (e as Error).message); } })());
      return new Response(JSON.stringify({ accepted: true }), { status: 202, headers: { ...cors, "Content-Type": "application/json" } });
    }
    // 오래 걸리는 분석은 응답을 먼저 돌려준 뒤 백그라운드에서 진행
    // @ts-ignore EdgeRuntime 은 Supabase 런타임 전역
    EdgeRuntime.waitUntil(analyze(survey_id));
    return new Response(JSON.stringify({ accepted: true }), { status: 202, headers: { ...cors, "Content-Type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ error: (e as Error).message }), { status: 400, headers: { ...cors, "Content-Type": "application/json" } });
  }
});
