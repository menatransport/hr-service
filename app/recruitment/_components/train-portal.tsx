"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Camera, CheckCircle2, ChevronRight, Loader2, MapPinCheck, PenLine, RotateCcw, Search, Square } from "lucide-react";

import { EvalQuestions } from "@/app/recruitment/_components/eval-form";
import { LightTheme } from "@/app/recruitment/_components/light-theme";
import { GeoError, currentGeo, shrinkPhoto } from "@/app/recruitment/_components/train-capture";
import { alertRequired, toastError, toastSuccess } from "@/lib/swal";
import { missingAnswers, type EvalAnswers } from "@/app/recruitment/_lib/trainee-eval";
import {
  SESSION_HEADER,
  SESSION_STORAGE_KEY,
  bangkokTime,
  type GeoPoint,
  type GeoStamp,
  type TrainDay,
  type TrainPerson,
  type TrainPortalData,
} from "@/app/recruitment/_lib/trainee-checkin";

/**
 * หน้าลงเวลาฝึกงาน + ประเมินรายวัน (`/recruitment/train`) — มือถือ ไม่ต้องล็อกอิน · ลิงก์เดียวทั้งบริษัท
 * brief `app/recruitment/_docs/2026-12-07-trainee-checkin-eval.md` · กติกาที่ `trainee-checkin.ts`
 *
 * เลือกชื่อ → ยืนยันวันเกิด (ครั้งแรกในเครื่อง) → หน้าหลักมีปุ่มใหญ่ปุ่มเดียวตามสถานะของวันนี้:
 * เริ่มฝึก (เซลฟี่ + GPS) → ฝึกเสร็จ → ประเมิน · วันที่ยังไม่ประเมินขึ้นเป็น “ค้างประเมิน” ทำย้อนหลังได้
 */

const API = "/api/recruitment/public/train";
const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

class Gone extends Error {}

function readSession(): string {
  try {
    return localStorage.getItem(SESSION_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function writeSession(token: string) {
  try {
    if (token) localStorage.setItem(SESSION_STORAGE_KEY, token);
    else localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    /* โหมดส่วนตัว — ใช้ได้แค่รอบนี้ */
  }
}

/** เรียก API พร้อม session · 401 = `Gone` (กลับไปเลือกชื่อ) */
async function call<T>(path: string, init: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const headers: Record<string, string> = { [SESSION_HEADER]: readSession() };
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      method: init.method ?? (init.body !== undefined || init.form ? "POST" : "GET"),
      headers,
      body: init.form ?? (init.body !== undefined ? JSON.stringify(init.body) : undefined),
    });
  } catch {
    throw new Error("เชื่อมต่อไม่ได้ — ตรวจอินเทอร์เน็ตแล้วลองใหม่");
  }
  const json = (await res.json().catch(() => ({}))) as { error?: string };
  if (res.status === 401) throw new Gone();
  if (!res.ok) throw new Error(json.error || "ทำรายการไม่สำเร็จ");
  return json as T;
}

/** `อ. 8 ธ.ค.` */
function shortDate(iso: string): string {
  return new Intl.DateTimeFormat("th-TH", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(`${iso}T00:00:00Z`),
  );
}

/** วันที่ฝึกเสร็จแล้วแต่ยังไม่ประเมิน (ไม่นับวันนี้ — การ์ดวันนี้มีปุ่มของมันเอง) · ใหม่ → เก่า ตาม `days` */
function pendingDays(data: TrainPortalData): TrainDay[] {
  return data.days.filter((d) => d.date !== data.today && d.state === "done" && !d.evaluated);
}

/**
 * วันที่ต้องประเมินก่อนใช้งานต่อ (Bew 7 ธ.ค. 2569) — วันนี้ที่ลงเวลาออกแล้ว ก่อน แล้วค่อยงานเมื่อวาน
 * มีค่า = หน้าหลักเด้งกล่องปิดไม่ได้ + แบบประเมินของวันนั้นไม่มีปุ่มกลับ
 */
function requiredDay(data: TrainPortalData): TrainDay | undefined {
  const yesterday = new Date(`${data.today}T00:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const due = new Set([data.today, yesterday.toISOString().slice(0, 10)]);
  return data.days.find((d) => due.has(d.date) && d.state === "done" && !d.evaluated);
}

type View =
  | { kind: "boot" }
  | { kind: "pick" }
  | { kind: "verify"; person: TrainPerson }
  | { kind: "home" }
  /** `finish` = มาจากปุ่มฝึกเสร็จ — ยังไม่ลงเวลาออก จะลงตอนกดส่งแบบประเมิน */
  | { kind: "eval"; date: string; finish?: GeoStamp };

export function TrainPortal({ preselect }: { preselect: string }) {
  const [view, setView] = useState<View>({ kind: "boot" });
  const [people, setPeople] = useState<TrainPerson[] | null>(null);
  const [data, setData] = useState<TrainPortalData | null>(null);
  const nagged = useRef(false);

  const loadPeople = useCallback(async () => {
    try {
      const out = await call<{ people: TrainPerson[] }>("");
      setPeople(out.people);
      return out.people;
    } catch (err) {
      toastError("โหลดรายชื่อไม่สำเร็จ", err instanceof Error ? err.message : undefined);
      setPeople([]);
      return [];
    }
  }, []);

  const toPicker = useCallback(async () => {
    writeSession("");
    setData(null);
    const list = await loadPeople();
    const hit = preselect ? list.find((p) => p.id === preselect || p.requisitionId === preselect) : undefined;
    setView(hit ? { kind: "verify", person: hit } : { kind: "pick" });
  }, [loadPeople, preselect]);

  /** โหลดหน้าหลักใหม่ · session ตาย = กลับไปเลือกชื่อ */
  const reload = useCallback(async () => {
    try {
      setData(await call<TrainPortalData>("/me"));
      return true;
    } catch (err) {
      if (err instanceof Gone) await toPicker();
      else toastError("โหลดข้อมูลไม่สำเร็จ", err instanceof Error ? err.message : undefined);
      return false;
    }
  }, [toPicker]);

  /* มี session = เข้าหน้าหลักเลย (โหลดพังเพราะเน็ต = หน้าหลักขึ้นปุ่มลองใหม่) · session ตาย = `reload` พาไปเลือกชื่อเอง */
  useEffect(() => {
    void (async () => {
      if (!readSession()) await toPicker();
      else if ((await reload()) || readSession()) setView({ kind: "home" });
    })();
  }, [reload, toPicker]);

  /** เรียก action — session ตายระหว่างทาง = กลับไปเลือกชื่อ */
  const act = useCallback(
    async <T,>(run: () => Promise<T>, failTitle: string): Promise<T | null> => {
      try {
        return await run();
      } catch (err) {
        if (err instanceof Gone) await toPicker();
        else toastError(failTitle, err instanceof Error ? err.message : undefined);
        return null;
      }
    },
    [toPicker],
  );

  /* ลงเวลาออกวันนี้แล้ว / งานเมื่อวาน ยังไม่ประเมิน = บังคับประเมิน — กล่องปิดไม่ได้ ปุ่มเดียวพาไปแบบประเมิน
   * เด้งทุกครั้งที่เข้าหน้าหลัก · reload ระหว่างอยู่หน้าหลักไม่เด้งซ้ำ */
  useEffect(() => {
    if (view.kind !== "home") {
      nagged.current = false;
      return;
    }
    if (!data || nagged.current) return;
    const day = requiredDay(data);
    if (!day) return;
    nagged.current = true;
    void alertRequired(
      day.date === data.today ? "ยังไม่ได้ประเมินงานวันนี้" : "ยังไม่ได้ประเมินงานเมื่อวาน",
      `${shortDate(day.date)} · ฝึกวันที่ ${day.trainingDay} — ต้องประเมินก่อนจึงใช้งานต่อได้`,
      "ประเมินเลย",
    ).then(() => setView({ kind: "eval", date: day.date }));
  }, [view.kind, data]);

  async function notMe() {
    await call("/session", { method: "DELETE" }).catch(() => undefined);
    await toPicker();
  }

  return (
    <div className="recruit-canvas min-h-dvh">
      <LightTheme />
      <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 pt-6 pb-28">
        {view.kind === "boot" ? (
          <Spinner />
        ) : view.kind === "pick" ? (
          <Picker people={people} onPick={(person) => setView({ kind: "verify", person })} />
        ) : view.kind === "verify" ? (
          <Verify
            person={view.person}
            onBack={() => setView({ kind: "pick" })}
            onDone={async (token) => {
              writeSession(token);
              if (await reload()) setView({ kind: "home" });
            }}
          />
        ) : !data ? (
          <div className="flex flex-col items-center gap-3 py-24 text-13 text-mut">
            โหลดข้อมูลไม่สำเร็จ
            <button type="button" onClick={() => void reload()} className="btn-sec px-4 py-2 text-13">
              ลองใหม่
            </button>
          </div>
        ) : view.kind === "home" ? (
          <Home
            data={data}
            act={act}
            onEval={(date, finish) => setView({ kind: "eval", date, finish })}
            onNotMe={notMe}
            reload={reload}
          />
        ) : (
          <EvalDay
            data={data}
            date={view.date}
            finish={view.finish}
            act={act}
            onBack={() => setView({ kind: "home" })}
            onSaved={async () => {
              await reload();
              setView({ kind: "home" });
              window.scrollTo({ top: 0 });
            }}
          />
        )}
      </main>
    </div>
  );
}

type Act = <T>(run: () => Promise<T>, failTitle: string) => Promise<T | null>;

function Spinner() {
  return (
    <p role="status" className="flex items-center justify-center gap-2 py-24 text-13 text-mut">
      <Loader2 size={18} className="animate-spin" aria-hidden />
      กำลังโหลด…
    </p>
  );
}

/* ------------------------------------------------------------------ เลือกชื่อ */

function Picker({ people, onPick }: { people: TrainPerson[] | null; onPick: (p: TrainPerson) => void }) {
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const k = q.trim().toLowerCase();
    return (people ?? []).filter((p) => !k || `${p.name} ${p.nickname}`.toLowerCase().includes(k));
  }, [people, q]);

  return (
    <>
      <header className="flex flex-col gap-1 pt-2">
        <h1 className="text-20 font-semibold text-ink">ลงเวลาฝึกงาน</h1>
        <p className="text-13 text-mut">เลือกชื่อของคุณ</p>
      </header>
      <label className="flex items-center gap-2 rounded-field border border-line bg-base-100 px-3 focus-within:border-primary">
        <Search size={16} className="text-mut" aria-hidden />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="ค้นหาชื่อ / ชื่อเล่น"
          className="h-11 flex-1 bg-transparent text-15 outline-none"
        />
      </label>
      {!people ? (
        <Spinner />
      ) : (
        <ul className="flex flex-col overflow-hidden rounded-box border border-line bg-base-100">
          {shown.map((p) => (
            <li key={p.id} className="border-b border-line last:border-b-0">
              <button
                type="button"
                onClick={() => onPick(p)}
                className="flex w-full cursor-pointer items-center gap-3 px-4 py-3.5 text-left active:bg-base-200"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-15 font-medium text-ink">
                    {p.name}
                    {p.nickname ? <span className="font-normal text-mut"> ({p.nickname})</span> : null}
                  </span>
                  {p.plant ? <span className="truncate text-12-5 text-mut">{p.plant}</span> : null}
                </span>
                <ChevronRight size={18} className="text-mut" aria-hidden />
              </button>
            </li>
          ))}
          {!shown.length ? (
            <li className="px-4 py-8 text-center text-13 text-mut">
              {people.length ? "ไม่พบชื่อนี้" : "ยังไม่มีรายชื่อฝึกงาน — ติดต่อ RC"}
            </li>
          ) : null}
        </ul>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ ยืนยันวันเกิด */

function Verify({
  person,
  onBack,
  onDone,
}: {
  person: TrainPerson;
  onBack: () => void;
  onDone: (token: string) => Promise<void>;
}) {
  const [d, setD] = useState("");
  const [m, setM] = useState("");
  const [y, setY] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const thisYear = new Date().getFullYear() + 543;
  const years = Array.from({ length: 55 }, (_, i) => thisYear - 18 - i);
  const ready = d && m && y;

  async function submit() {
    if (!ready) return;
    setSending(true);
    setError("");
    try {
      const birthDate = `${Number(y) - 543}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
      const out = await call<{ session: string }>("/session", { body: { id: person.id, birthDate } });
      await onDone(out.session);
    } catch (err) {
      setError(err instanceof Error ? err.message : "ยืนยันไม่สำเร็จ");
    } finally {
      setSending(false);
    }
  }

  const select = "h-12 rounded-field border border-line bg-base-100 px-2 text-15 outline-none focus:border-primary";
  return (
    <>
      <BackButton onClick={onBack} label="เลือกชื่อใหม่" />
      <header className="flex flex-col gap-1">
        <h1 className="text-20 font-semibold text-ink">
          {person.name}
          {person.nickname ? <span className="font-normal text-mut"> ({person.nickname})</span> : null}
        </h1>
        <p className="text-13 text-mut">ยืนยันวันเกิด — ทำครั้งเดียว เครื่องนี้จะจำไว้</p>
      </header>
      <div className="grid grid-cols-[1fr_1.4fr_1.3fr] gap-2">
        <select aria-label="วัน" value={d} onChange={(e) => setD(e.target.value)} className={select}>
          <option value="">วัน</option>
          {Array.from({ length: 31 }, (_, i) => (
            <option key={i} value={i + 1}>
              {i + 1}
            </option>
          ))}
        </select>
        <select aria-label="เดือน" value={m} onChange={(e) => setM(e.target.value)} className={select}>
          <option value="">เดือน</option>
          {MONTHS.map((label, i) => (
            <option key={label} value={i + 1}>
              {label}
            </option>
          ))}
        </select>
        <select aria-label="ปี พ.ศ." value={y} onChange={(e) => setY(e.target.value)} className={select}>
          <option value="">ปี พ.ศ.</option>
          {years.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      </div>
      {error ? (
        <p role="alert" className="text-13 text-alert">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        onClick={submit}
        disabled={!ready || sending}
        className="btn-pri flex h-12 items-center justify-center gap-2 text-15 font-semibold disabled:opacity-50"
      >
        {sending ? <Loader2 size={16} className="animate-spin" aria-hidden /> : null}
        ยืนยัน
      </button>
    </>
  );
}

function BackButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} className="-ml-1 flex w-fit cursor-pointer items-center gap-1 text-13 text-mut">
      <ArrowLeft size={16} aria-hidden />
      {label}
    </button>
  );
}

/* ------------------------------------------------------------------ หน้าหลัก */

function Home({
  data,
  act,
  reload,
  onEval,
  onNotMe,
}: {
  data: TrainPortalData;
  act: Act;
  reload: () => Promise<boolean>;
  onEval: (date: string, finish?: GeoStamp) => void;
  onNotMe: () => void;
}) {
  const today = data.days.find((d) => d.date === data.today);
  const pending = pendingDays(data);
  const history = data.days.filter((d) => d.date !== data.today).slice(0, 14);

  return (
    <>
      <header className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h1 className="truncate text-20 font-semibold text-ink">
            {data.name}
            {data.nickname ? <span className="font-normal text-mut"> ({data.nickname})</span> : null}
          </h1>
          <p className="text-13 text-mut">
            ฝึกวันที่ <span className="font-semibold text-ink tabular-nums">{today?.trainingDay ?? data.trainingDay}</span>
            {data.plant ? ` · ${data.plant}` : ""}
          </p>
          {data.trainer ? <p className="text-12-5 text-mut">ครูฝึก {data.trainer}</p> : null}
        </div>
        <button type="button" onClick={onNotMe} className="cursor-pointer pt-1 text-12-5 text-mut underline-offset-2 hover:underline">
          ไม่ใช่ฉัน
        </button>
      </header>

      <TodayCard data={data} day={today} act={act} reload={reload} onEval={onEval} />

      {pending.length ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-13 font-semibold text-ink">
            ค้างประเมิน <span className="text-alert tabular-nums">{pending.length}</span>
          </h2>
          <ul className="flex flex-col overflow-hidden rounded-box border border-line bg-base-100">
            {pending.map((d) => (
              <li key={d.date} className="border-b border-line last:border-b-0">
                <button
                  type="button"
                  onClick={() => onEval(d.date)}
                  className="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left active:bg-base-200"
                >
                  <span className="flex-1 text-14">{shortDate(d.date)}</span>
                  <span className="text-12-5 text-mut">ฝึกวันที่ {d.trainingDay}</span>
                  <span className="text-13 font-medium text-primary">ประเมิน</span>
                  <ChevronRight size={16} className="text-primary" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {history.length ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-13 font-semibold text-ink">ที่ผ่านมา</h2>
          <ul className="flex flex-col rounded-box border border-line bg-base-100 px-4">
            {history.map((d) => (
              <li key={d.date} className="flex items-center gap-3 border-b border-line py-2.5 text-13 last:border-b-0">
                <span className="w-24 flex-none text-ink">{shortDate(d.date)}</span>
                <span className="flex-1 text-mut tabular-nums">
                  {bangkokTime(d.startAt)}–{bangkokTime(d.endAt) || "…"}
                  {d.source === "rc" ? " · RC ลงให้" : ""}
                </span>
                {d.evaluated ? (
                  <button type="button" onClick={() => onEval(d.date)} className="flex cursor-pointer items-center gap-1 text-success">
                    <CheckCircle2 size={15} aria-hidden />
                    ประเมินแล้ว
                  </button>
                ) : (
                  <span className="text-alert">ยังไม่ประเมิน</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

function TodayCard({
  data,
  day,
  act,
  reload,
  onEval,
}: {
  data: TrainPortalData;
  day: TrainDay | undefined;
  act: Act;
  reload: () => Promise<boolean>;
  onEval: (date: string, finish?: GeoStamp) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const geoRef = useRef<Promise<GeoPoint> | null>(null);
  const [shot, setShot] = useState<{ file: File; url: string } | null>(null);
  const [geo, setGeo] = useState<GeoPoint | null>(null);
  const [geoError, setGeoError] = useState<GeoError | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => () => (shot ? URL.revokeObjectURL(shot.url) : undefined), [shot]);

  function locate() {
    setGeo(null);
    setGeoError(null);
    const p = currentGeo();
    geoRef.current = p;
    p.then(setGeo, (err) => setGeoError(err instanceof GeoError ? err : new GeoError("หาตำแหน่งไม่สำเร็จ", "unavailable")));
  }

  /* กดปุ่มเดียว = เปิดกล้องทันที (ต้องอยู่ในจังหวะแตะ ไม่งั้น iOS ไม่ยอมเปิด) + เริ่มหา GPS ไปพร้อมกัน */
  function startCapture() {
    locate();
    fileRef.current?.click();
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    const small = await shrinkPhoto(file);
    setShot({ file: small, url: URL.createObjectURL(small) });
  }

  async function confirmStart() {
    if (!shot || !(geo || geoError)) return;
    setBusy(true);
    const form = new FormData();
    form.set("photo", shot.file);
    /* ไม่มีตำแหน่ง = ยังลงเวลาได้ แต่ RC เห็นธง (Bew 11 ธ.ค. 2569) */
    if (geo) {
      form.set("lat", String(geo.lat));
      form.set("lng", String(geo.lng));
      form.set("acc", String(geo.acc));
    } else if (geoError) form.set("miss", geoError.reason);
    const out = await act(() => call("/checkin", { form }), "เริ่มฝึกไม่สำเร็จ");
    if (out) {
      setShot(null);
      await reload();
      toastSuccess("เริ่มฝึกแล้ว", "ฝึกเสร็จแล้วกด “ฝึกเสร็จ”");
    }
    setBusy(false);
  }

  /* ฝึกเสร็จ = เก็บตำแหน่งไว้ก่อน แล้วไปแบบประเมิน — เวลาออกลงตอนกดส่งแบบประเมิน (Bew 7 ธ.ค. 2569) */
  async function finish() {
    setBusy(true);
    try {
      onEval(data.today, await currentGeo());
    } catch (err) {
      /* หาตำแหน่งไม่ได้ = ไปประเมินต่อ ลงเวลาออกแบบไม่มีตำแหน่ง (RC เห็นธง) */
      if (err instanceof GeoError) onEval(data.today, { miss: err.reason });
      else toastError("ยังไม่ได้ตำแหน่ง", err instanceof Error ? err.message : undefined);
    }
    setBusy(false);
  }

  const card = "flex flex-col items-center gap-4 rounded-box border border-line bg-base-100 px-5 py-6 text-center";
  const label = (
    <p className="text-12-5 font-medium tracking-wide text-mut">วันนี้ · {shortDate(data.today)}</p>
  );

  /* ---- ยังไม่เริ่ม: ถ่ายเซลฟี่ */
  if (!day) {
    return (
      <section className={card}>
        {label}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="user"
          hidden
          onChange={(e) => {
            void onFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {shot ? (
          <>
            {/* รูปเต็มกรอบ (Bew 7 ธ.ค. 2569) · GPS เหลือแค่ไอคอนบนรูป — ได้แล้ว = หมุดเขียวมีเครื่องหมายถูก · หาไม่ได้ = ไม่ขึ้นอะไร */}
            <figure className="relative w-full overflow-hidden rounded-box bg-base-200 shadow-[0_12px_32px_-16px] shadow-ink/40">
              {/* eslint-disable-next-line @next/next/no-img-element -- blob: ในเครื่อง */}
              <img src={shot.url} alt="เซลฟี่" className="aspect-[3/4] w-full object-cover" />
              {/* หา GPS ไม่ได้ = เงียบ ไม่บอกคนขับ — RC เห็นธงฝั่งเดียว (Bew 11 ธ.ค. 2569) */}
              {geoError ? null : (
                <span
                  role="status"
                  aria-label={geo ? "ได้ตำแหน่งแล้ว" : "กำลังหาตำแหน่ง"}
                  className={`absolute top-3 right-3 flex size-10 items-center justify-center rounded-full shadow-md backdrop-blur ${
                    geo ? "bg-success text-white" : "bg-base-100/85 text-mut"
                  }`}
                >
                  {geo ? (
                    <MapPinCheck size={20} strokeWidth={2.2} aria-hidden />
                  ) : (
                    <Loader2 size={18} className="animate-spin" aria-hidden />
                  )}
                </span>
              )}
              <button
                type="button"
                onClick={startCapture}
                className="absolute bottom-3 left-3 flex cursor-pointer items-center gap-1.5 rounded-full bg-ink/55 px-3.5 py-2 text-13 font-medium text-white backdrop-blur transition active:scale-95"
              >
                <RotateCcw size={14} aria-hidden />
                ถ่ายใหม่
              </button>
            </figure>
            <button
              type="button"
              onClick={confirmStart}
              disabled={!(geo || geoError) || busy}
              className="btn-pri flex h-12 w-full items-center justify-center gap-2 text-15 font-semibold disabled:opacity-50"
            >
              {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : null}
              ยืนยันเริ่มฝึก
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={startCapture}
              className="flex size-36 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-full bg-primary text-white shadow-[0_10px_30px_-10px] shadow-primary/70 transition active:scale-95"
            >
              <Camera size={34} strokeWidth={1.8} aria-hidden />
              <span className="text-16 font-semibold">เริ่มฝึก</span>
            </button>
            <p className="text-13 text-mut">ถ่ายเซลฟี่ + บันทึกตำแหน่ง</p>
          </>
        )}
      </section>
    );
  }

  /* ---- กำลังฝึก */
  if (day.state === "training") {
    return (
      <section className={card}>
        {label}
        <p className="flex items-center gap-2 text-15 text-ink">
          <span className="relative flex size-2.5">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60" />
            <span className="relative inline-flex size-2.5 rounded-full bg-success" />
          </span>
          กำลังฝึก · เริ่ม <span className="font-semibold tabular-nums">{bangkokTime(day.startAt)}</span>
        </p>
        <button
          type="button"
          onClick={finish}
          disabled={busy}
          className="flex size-36 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-full bg-ink text-white shadow-[0_10px_30px_-12px] shadow-ink/60 transition active:scale-95 disabled:opacity-60"
        >
          {busy ? <Loader2 size={30} className="animate-spin" aria-hidden /> : <Square size={30} strokeWidth={1.8} aria-hidden />}
          <span className="text-16 font-semibold">ฝึกเสร็จ</span>
        </button>
        <p className="text-13 text-mut">กดเมื่อฝึกเสร็จ → ประเมิน · ส่งแล้วจึงลงเวลาออก</p>
      </section>
    );
  }

  /* ---- เสร็จแล้ว */
  return (
    <section className={card}>
      {label}
      <p className="text-14 text-mut tabular-nums">
        {bangkokTime(day.startAt)} – {bangkokTime(day.endAt)}
        {day.source === "rc" ? " · RC ลงให้" : ""}
      </p>
      {day.evaluated ? (
        <>
          <CheckCircle2 size={44} strokeWidth={1.6} className="text-success" aria-hidden />
          <p className="text-16 font-semibold text-ink">ประเมินแล้ว · ขอบคุณ</p>
          <button type="button" onClick={() => onEval(day.date)} className="btn-sec flex items-center gap-1.5 px-4 py-2 text-13">
            <PenLine size={14} aria-hidden />
            แก้คำตอบ
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => onEval(day.date)}
          className="btn-pri h-12 w-full text-15 font-semibold"
        >
          ประเมินวันนี้
        </button>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ แบบประเมิน */

function EvalDay({
  data,
  date,
  finish,
  act,
  onBack,
  onSaved,
}: {
  data: TrainPortalData;
  date: string;
  finish?: GeoStamp;
  act: Act;
  onBack: () => void;
  onSaved: () => Promise<void>;
}) {
  const day = data.days.find((d) => d.date === date);
  const [answers, setAnswers] = useState<EvalAnswers>(() => day?.answers ?? {});
  const [missing, setMissing] = useState<Set<string>>(new Set());
  const [sending, setSending] = useState(false);
  const locked = requiredDay(data)?.date === date;

  async function submit() {
    const gaps = missingAnswers(data.form.questions, answers);
    if (gaps.length) {
      setMissing(new Set(gaps.map((q) => q.key)));
      document.getElementById(`eval-${gaps[0].key}`)?.closest("li")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setSending(true);
    /* ลงเวลาออกก่อน (ประเมินได้เฉพาะวันที่ฝึกเสร็จ) — ประเมินพังหลังจากนี้ = วันนี้ค้างประเมิน หน้าหลักบังคับให้ส่งอยู่ดี */
    const stamped = finish ? await act(() => call("/finish", { body: finish }), "ลงเวลาออกไม่สำเร็จ") : true;
    const out = stamped
      ? await act(() => call("/eval", { body: { date, answers, formVersion: data.form.version } }), "ส่งไม่สำเร็จ")
      : null;
    setSending(false);
    if (out) {
      toastSuccess(finish ? "ส่งแล้ว · ลงเวลาออกแล้ว" : "ส่งแล้ว");
      await onSaved();
    } else if (stamped && finish) await onSaved();
  }

  return (
    <>
      {locked ? null : <BackButton onClick={onBack} label="กลับ" />}
      <header className="flex flex-col gap-0.5">
        <h1 className="text-20 font-semibold text-ink">ประเมินการฝึก</h1>
        <p className="text-13 text-mut">
          {date === data.today ? "วันนี้" : shortDate(date)} · ฝึกวันที่ {day?.trainingDay ?? "–"}
        </p>
        {finish ? <p className="text-13 font-medium text-primary">ส่งแบบประเมินแล้วจึงลงเวลาออก</p> : null}
      </header>
      <EvalQuestions
        questions={data.form.questions}
        answers={answers}
        missing={missing}
        onChange={(key, value) => {
          setAnswers((prev) => ({ ...prev, [key]: value }));
          if (missing.has(key)) setMissing((prev) => new Set([...prev].filter((k) => k !== key)));
        }}
      />
      {missing.size ? (
        <p role="alert" className="text-13 text-alert">
          ยังไม่ได้ตอบ {missing.size} ข้อ
        </p>
      ) : null}
      <div className="fixed inset-x-0 bottom-0 border-t border-line bg-base-100/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto max-w-md">
          <button
            type="button"
            onClick={submit}
            disabled={sending}
            className="btn-pri flex h-12 w-full items-center justify-center gap-2 text-15 font-semibold disabled:opacity-60"
          >
            {sending ? <Loader2 size={16} className="animate-spin" aria-hidden /> : null}
            {day?.evaluated ? "บันทึกการแก้ไข" : finish ? "ส่ง + ลงเวลาออก" : "ส่ง"}
          </button>
        </div>
      </div>
    </>
  );
}
