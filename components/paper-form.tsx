"use client";

import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import styles from "@/components/my-papers.module.css";
import { PaperNotice, askPaper, isDone } from "@/components/paper-notice";
import { PaperThumb } from "@/components/paper-thumb";
import { isPdf, makePictures, sendFile, type FileProblem, type OutgoingFile, type Pictures } from "@/lib/paper-files";
import { paperProjects, type PapersCopy } from "@/lib/papers-copy";
import { MOST_BYTES, PAPER_KINDS, PAPER_STATES, draftOf, fieldsOf, webpName } from "@/lib/papers-model.mjs";
import { sizeText } from "@/lib/records-model.mjs";
import { fill } from "@/lib/reserve-copy";
import type { Paper, PaperAnswer, PaperFile, PaperKind, PaperVisibility } from "@/lib/server/papers-db";
import type { Locale } from "@/lib/site-data";

type Draft = ReturnType<typeof draftOf>;
type TextField = Exclude<keyof Draft, "kind" | "facts" | "project">;
type Picked = Pictures & { name: string; preview: string };
type Props = { words: PapersCopy; locale: Locale; paper: Paper | null; onDone: (state: PaperVisibility, hasNewFiles: boolean) => void; onClose: () => void };

/**
 * A new paper or one of mine. One button saves the text, sends the files and sets who sees it, in this order; a paper that
 * fewer people shall see is taken back before anything else. Each step can run again without harm, so after a refusal or a break the same button goes on, and nothing typed or picked is lost.
 */
export function PaperForm({ words, locale, paper, onDone, onClose }: Props) {
  const { form: copy } = words, prefix = useId(), at = (field: string) => `${prefix}-${field}`;
  const [draft, setDraft] = useState<Draft>(() => draftOf(paper));
  const [visibility, setVisibility] = useState<PaperVisibility>(paper && paper.state !== "taken_down" ? paper.state : "draft");
  const [pdf, setPdf] = useState<File | null>(null), [pictures, setPictures] = useState<Picked | null>(null);
  const [fileProblem, setFileProblem] = useState<{ slot: "pdf" | "page"; text: string } | null>(null);
  const [step, setStep] = useState<{ text: string; share?: number } | null>(null), [refusal, setRefusal] = useState<{ answer: PaperAnswer; more: string } | null>(null);
  const [isDirty, setDirty] = useState(false);
  // what an earlier press of the button already reached
  const reached = useRef<{ id: number | null; request: string | null }>({ id: paper?.id ?? null, request: null });
  const top = useRef<HTMLHeadingElement>(null), focused = useRef<Element | null>(null);

  useEffect(() => top.current?.focus(), []);
  // a disabled field loses the focus: afterwards it goes to what was wrong, or back to where it was
  const isBusy = step !== null, wrong = refusal?.answer.field;
  useEffect(() => {
    if (isBusy || !focused.current) return;
    const to = (wrong && document.getElementById(`${prefix}-${wrong}`)) || focused.current;
    focused.current = null;
    if (to instanceof HTMLElement) to.focus();
  }, [isBusy, wrong, prefix]);
  useEffect(() => {
    if (!isDirty) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [isDirty]);
  const preview = pictures?.preview;
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const change = (part: Partial<Draft>) => { setDirty(true); setDraft((was) => ({ ...was, ...part })); };
  const setFact = (i: number, part: Partial<Draft["facts"][number]>) => change({ facts: draft.facts.map((fact, k) => (k === i ? { ...fact, ...part } : fact)) });

  async function pick(slot: "pdf" | "page", event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = "";                                               // the same file can be picked again after a change
    const refuse = (text: string) => setFileProblem({ slot, text });
    const problem = (name: FileProblem) => refuse(words.pictures[name]);
    focused.current = event.target;
    setFileProblem(null); setStep({ text: fill(copy.preparing, { file: words.slots[slot] }) });
    try {
      if (slot === "pdf") {
        if (file.size > MOST_BYTES.pdf) return refuse(fill(words.results.too_large, { limit: `${MOST_BYTES.pdf / 2 ** 20} MB` }));
        if (!(await isPdf(file))) return problem("not_pdf");
        setPdf(file);
      } else {
        const made = await makePictures(file);
        if ("problem" in made) return problem(made.problem);
        setPictures({ ...made, name: file.name, preview: URL.createObjectURL(made.thumbnail) });
      }
      setDirty(true);
    } finally {
      setStep(null);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (step) return;
    setRefusal(null);
    const at = reached.current;
    let isTextSaved = false;
    /** True when the step is done. Otherwise the member reads why, and what is kept. */
    const passed = (answer: PaperAnswer, isFile = false) => {
      if (isDone(answer)) return true;
      const again = isFile && ["unreachable", "not_wanted"].includes(answer.result);
      setRefusal({ answer, more: ` ${isTextSaved ? copy.savedText : copy.kept}${again ? ` ${copy.resume}` : ""}` });
      return false;
    };
    // always asked: the list beside this form, another tab or an organizer can have changed it since the form opened
    const setState = async () => !at.id || passed(await askPaper({ do: "state", paper: at.id, state: visibility }));
    focused.current = document.activeElement;
    setStep({ text: copy.saving });
    try {
      // taken back first: nobody reads the new text who shall not, and a paper that others see may not lose its title.
      // A draft that becomes visible waits for its text and files
      const isSeen = paper !== null && paper.state !== "draft";
      if ((visibility === "draft" || (visibility === "members" && isSeen)) && !(await setState())) return;
      const fields = fieldsOf(draft);
      at.request ??= crypto.randomUUID();
      const text = await askPaper(at.id ? { do: "update", paper: at.id, fields } : { do: "create", request: at.request, fields });
      at.id ??= text.id ?? null;
      if (!passed(text) || !at.id) return;
      isTextSaved = true;
      const files: OutgoingFile[] = [
        ...(pdf ? [{ slot: "pdf" as const, name: pdf.name.replace(/\p{Cc}/gu, "").slice(0, 200), blob: pdf }] : []),
        ...(pictures ? [{ slot: "page" as const, name: webpName(pictures.name), blob: pictures.page }, { slot: "thumbnail" as const, name: webpName(pictures.name), blob: pictures.thumbnail }] : []),
      ];
      for (const file of files) {
        const show = (share: number) => setStep({ text: fill(copy.sending, { file: words.slots[file.slot], percent: Math.round(share * 100) }), share });
        show(0);
        if (!passed(await sendFile(at.id, file, askPaper, show), true)) return;
      }
      setStep({ text: copy.saving });
      if (!(await setState())) return;
      onDone(visibility, files.length > 0);
    } finally {
      setStep(null);
    }
  }

  const field = (name: string, control: ReactNode, { hint, size }: { hint?: string; size?: "half" | "full" } = {}) => <div className={`${styles.field}${size ? ` ${styles[size]}` : ""}`}>
    <label htmlFor={at(name)}>{copy.fields[name as keyof typeof copy.fields]}</label>
    {control}
    {hint && <small id={at(`${name}-hint`)}>{hint}</small>}
  </div>;
  const common = (name: TextField, hint?: string) => ({
    id: at(name), className: "st-field", value: draft[name], "aria-invalid": wrong === name || undefined, "aria-describedby": hint ? at(`${name}-hint`) : undefined,
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => change({ [name]: event.target.value }),
  });
  const { hints } = copy;

  return <section className={`st-sheet ${styles.form}`} aria-labelledby={at("name")}>
    <form onSubmit={save}>
      <h2 id={at("name")} ref={top} tabIndex={-1}>{paper ? copy.edit : copy.new}</h2>
      <fieldset disabled={Boolean(step)}>
        <div className={styles.fields}>
          {field("title", <input {...common("title")} maxLength={200} />, { size: "half" })}
          {field("title_en", <input {...common("title_en")} maxLength={200} />, { size: "half" })}
          {field("authors", <input {...common("authors", hints.authors)} maxLength={300} />, { hint: hints.authors, size: "full" })}
          {field("kind", <select id={at("kind")} className="st-field" value={draft.kind} onChange={(event) => change({ kind: event.target.value as PaperKind })}>
            {PAPER_KINDS.map((kind) => <option key={kind} value={kind}>{words.kinds[kind]}</option>)}
          </select>)}
          {field("happened_on", <input {...common("happened_on")} type="date" max="9999-12-31" />)}
          {field("project", <select id={at("project")} className="st-field" value={draft.project} onChange={(event) => change({ project: event.target.value })}>
            <option value="">{copy.noProject}</option>
            {paperProjects.map(({ slug, name }) => <option key={slug} value={slug}>{name[locale]}</option>)}
            {draft.project && !paperProjects.some(({ slug }) => slug === draft.project) && <option value={draft.project}>{draft.project}</option>}
          </select>)}
          {field("venues", <textarea {...common("venues", hints.venues)} rows={2} maxLength={460} />, { hint: hints.venues, size: "half" })}
          {field("venues_en", <textarea {...common("venues_en", hints.venues)} rows={2} maxLength={460} />, { hint: hints.venues, size: "half" })}
          {field("background", <textarea {...common("background", hints.background)} rows={4} maxLength={1000} />, { hint: hints.background, size: "full" })}
        </div>

        <fieldset className={styles.facts} id={at("facts")} tabIndex={-1} aria-describedby={at("facts-hint")}>
          <legend>{copy.fields.facts}</legend>
          {draft.facts.map((fact, i) => <div key={i}>
            <input className="st-field" maxLength={30} value={fact.label} aria-label={fill(copy.factName, { n: i + 1 })} onChange={(event) => setFact(i, { label: event.target.value })} />
            <input className="st-field" maxLength={120} value={fact.value} aria-label={fill(copy.factValue, { n: i + 1 })} onChange={(event) => setFact(i, { value: event.target.value })} />
            <button type="button" className="st-btn st-btn--small" aria-label={fill(copy.dropFact, { n: i + 1 })} onClick={() => change({ facts: draft.facts.filter((_, k) => k !== i) })}>−</button>
          </div>)}
          <p><button type="button" className="st-btn st-btn--small" disabled={draft.facts.length >= 10} onClick={() => change({ facts: [...draft.facts, { label: "", value: "" }] })}>{copy.addFact}</button>
            <small id={at("facts-hint")}>{hints.facts}</small></p>
        </fieldset>

        <fieldset className={styles.files} id="paper-files">
          <legend>{copy.files}</legend>
          <FileField id={at("pdf")} label={words.slots.pdf} accept="application/pdf" hint={hints.pdf} problem={fileProblem?.slot === "pdf" ? fileProblem.text : null}
            onPick={(event) => pick("pdf", event)}><Which words={words} file={paper?.files.pdf ?? null} chosen={pdf && { name: pdf.name, bytes: pdf.size }} /></FileField>
          <FileField id={at("page")} label={words.slots.page} accept="image/*" hint={`${hints.page} ${hints.thumbnail}`} problem={fileProblem?.slot === "page" ? fileProblem.text : null}
            onPick={(event) => pick("page", event)}>
            <Which words={words} file={paper?.files.page ?? null} chosen={pictures && { name: pictures.name, bytes: pictures.page.size }} />
            {pictures && <figure><PaperThumb src={pictures.preview} none="" /><figcaption>{copy.preview}</figcaption></figure>}
          </FileField>
        </fieldset>

        <div className={styles.end}>
          {field("visibility", <select id={at("visibility")} className="st-field" value={visibility} aria-describedby={at("visibility-hint")}
            onChange={(event) => { setDirty(true); setVisibility(event.target.value as PaperVisibility); }}>
            {PAPER_STATES.map((state) => <option key={state} value={state}>{words.states[state as PaperVisibility]}</option>)}
          </select>, { hint: visibility === "public" ? `${hints.public} ${hints.needs}` : hints.needs })}
          <div className={styles.buttons}>
            <button type="submit" className={`st-btn st-btn--primary ${styles.save}`}>{copy.save}</button>
            <button type="button" className={`st-btn ${styles.save}`} onClick={onClose}>{copy.cancel}</button>
          </div>
        </div>
      </fieldset>
      {step && <div className={styles.step}><p role="status">{step.text}</p>{step.share !== undefined && <progress aria-hidden="true" value={step.share} />}</div>}
      {refusal && <PaperNotice words={words} locale={locale} answer={refusal.answer}>{refusal.more}</PaperNotice>}
    </form>
  </section>;
}

/** Which file lies there now, and which one the button will send in its place. */
function Which({ words, file, chosen }: { words: PapersCopy; file: PaperFile | null; chosen: { name: string; bytes: number } | null }) {
  const { form: copy } = words, line = (text: string, { name, bytes }: { name: string; bytes: number }) => fill(text, { name, size: sizeText(bytes) });
  if (chosen) return <p><b>{line(copy.chosen, chosen)}</b></p>;
  return file && <p>{line(copy.current, file)}{!file.ready && <> {words.mine.pending}</>}</p>;
}

function FileField({ id, label, accept, hint, problem, onPick, children }: {
  id: string; label: string; accept: string; hint: string; problem: string | null; onPick: (event: ChangeEvent<HTMLInputElement>) => void; children: ReactNode;
}) {
  return <div className={styles.field}>
    <label htmlFor={id}>{label}</label>
    <input id={id} className="st-field" type="file" accept={accept} aria-describedby={`${id}-hint`} aria-invalid={Boolean(problem) || undefined} onChange={onPick} />
    <small id={`${id}-hint`}>{hint}</small>
    {children}
    {problem && <p className="st-note" role="alert">{problem}</p>}
  </div>;
}
