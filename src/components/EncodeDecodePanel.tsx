import { useEffect, useMemo, useState } from "react";
import {
  formatError,
  type DecodedParam,
  type DecodeResult,
  type DecodeScope,
  type EncodeForm,
  type EncodeResult,
  type EncodeTarget,
  type ParamField,
} from "../api";
import type { OdxWorkerClient } from "../worker/odx-client";
import { useLang, t } from "../i18n";
import { safeFilename } from "../download";
import { CopyButton } from "./CopyButton";
import { DownloadButton } from "./DownloadButton";

function toJson(data: unknown): string {
  return JSON.stringify(data, null, 2);
}

interface Props {
  client: OdxWorkerClient;
  serviceId: string;
}

type Tab = "encode" | "decode";

type FormValues = Record<string, unknown>;
type PathStep = string | number;

interface TargetOption {
  key: string;
  label: string;
  target: EncodeTarget;
  index: number;
  fields: ParamField[];
  isResponse: boolean;
}

export function EncodeDecodePanel({ client, serviceId }: Props) {
  const { lang } = useLang();
  const [tab, setTab] = useState<Tab>("encode");
  const [form, setForm] = useState<EncodeForm | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [targetKey, setTargetKey] = useState<string>("REQUEST");
  const [valuesByTarget, setValuesByTarget] = useState<Record<string, FormValues>>({});
  const [codedRequest, setCodedRequest] = useState("");
  const [lastRequestHex, setLastRequestHex] = useState<string | null>(null);
  const [encodeResult, setEncodeResult] = useState<EncodeResult | null>(null);
  const [encodeError, setEncodeError] = useState<string | null>(null);
  const [encoding, setEncoding] = useState(false);

  const [hexInput, setHexInput] = useState("");
  const [decodeRequestHex, setDecodeRequestHex] = useState("");
  const [decodeScope, setDecodeScope] = useState<DecodeScope>("LAYER");
  const [decodeResult, setDecodeResult] = useState<DecodeResult | null>(null);
  const [decodeError, setDecodeError] = useState<string | null>(null);
  const [decoding, setDecoding] = useState(false);

  useEffect(() => {
    setForm(null);
    setFormError(null);
    setTargetKey("REQUEST");
    setValuesByTarget({});
    setCodedRequest("");
    setLastRequestHex(null);
    setEncodeResult(null);
    setEncodeError(null);
    setHexInput("");
    setDecodeRequestHex("");
    setDecodeScope("LAYER");
    setDecodeResult(null);
    setDecodeError(null);
    setTab("encode");
    let cancelled = false;
    client.buildEncodeForm(serviceId).then(
      (form) => { if (!cancelled) setForm(form); },
      (e) => { if (!cancelled) setFormError(formatError(e)); },
    );
    return () => { cancelled = true; };
  }, [client, serviceId]);

  const options = useMemo(() => (form ? targetOptions(form, lang) : []), [form, lang]);
  const selected = options.find((o) => o.key === targetKey) ?? options[0];

  function setValueAt(path: PathStep[], v: unknown) {
    setValuesByTarget((prev) => ({
      ...prev,
      [targetKey]: setAt(prev[targetKey] ?? {}, path, v) as FormValues,
    }));
  }

  function onSelectTarget(key: string) {
    setTargetKey(key);
    setEncodeResult(null);
    setEncodeError(null);
  }

  async function onEncode() {
    if (!selected) return;
    setEncoding(true);
    setEncodeError(null);
    setEncodeResult(null);
    try {
      const raw = valuesByTarget[targetKey] ?? {};
      const payload = (prune(raw) as FormValues | undefined) ?? {};
      const result = selected.isResponse
        ? await client.encode(serviceId, payload, selected.target, selected.index, codedRequest.trim() || undefined)
        : await client.encode(serviceId, payload);
      setEncodeResult(result);
      if (!selected.isResponse) setLastRequestHex(result.hex);
    } catch (e) {
      setEncodeError(formatError(e));
    } finally {
      setEncoding(false);
    }
  }

  async function onDecode(hex: string, requestHex: string, scope: DecodeScope) {
    setDecoding(true);
    setDecodeError(null);
    setDecodeResult(null);
    try {
      const reqHex = scope === "LAYER" ? requestHex.trim() || undefined : undefined;
      setDecodeResult(await client.decode(serviceId, hex, reqHex, scope));
    } catch (e) {
      setDecodeError(formatError(e));
    } finally {
      setDecoding(false);
    }
  }

  function sendToDecode(hex: string, requestHex: string) {
    const scope: DecodeScope = "SERVICE";
    setHexInput(hex);
    setDecodeRequestHex(requestHex);
    setDecodeScope(scope);
    setTab("decode");
    onDecode(hex, requestHex, scope);
  }

  if (formError) {
    return <div className="codec-card"><div className="error-inline">{formError}</div></div>;
  }
  if (!form || !selected) {
    return <div className="codec-card"><div className="muted">{t("loading", lang)}</div></div>;
  }

  return (
    <div className="codec-card">
      <div className="codec-title">{t("codecTitle", lang)}</div>
      <div className="codec-tabs">
        <div className="segmented">
          <button
            className={`segmented-btn${tab === "encode" ? " active" : ""}`}
            onClick={() => setTab("encode")}
          >
            {t("encodeTab", lang)}
          </button>
          <button
            className={`segmented-btn${tab === "decode" ? " active" : ""}`}
            onClick={() => setTab("decode")}
          >
            {t("decodeTab", lang)}
          </button>
        </div>
      </div>

      {tab === "encode" ? (
        <EncodeTab
          options={options}
          selected={selected}
          onSelectTarget={onSelectTarget}
          values={valuesByTarget[targetKey] ?? {}}
          onChange={setValueAt}
          codedRequest={codedRequest}
          setCodedRequest={setCodedRequest}
          lastRequestHex={lastRequestHex}
          onEncode={onEncode}
          encoding={encoding}
          result={encodeResult}
          error={encodeError}
          onSendToDecode={(hex) =>
            sendToDecode(hex, selected.isResponse ? codedRequest : "")
          }
          onFillRandom={(fields) => {
            setValuesByTarget((prev) => ({
              ...prev,
              [targetKey]: generateRandomValues(fields),
            }));
          }}
        />
      ) : (
        <DecodeTab
          hexInput={hexInput}
          setHexInput={setHexInput}
          requestHex={decodeRequestHex}
          setRequestHex={setDecodeRequestHex}
          scope={decodeScope}
          setScope={setDecodeScope}
          serviceName={form.serviceName}
          onDecode={() => onDecode(hexInput, decodeRequestHex, decodeScope)}
          decoding={decoding}
          result={decodeResult}
          error={decodeError}
        />
      )}
    </div>
  );
}

function targetOptions(form: EncodeForm, lang: "zh" | "en"): TargetOption[] {
  const opts: TargetOption[] = [];
  if (form.hasRequest) {
    opts.push({
      key: "REQUEST",
      label: form.requestName
        ? `${t("requestLabel", lang)} · ${form.requestName}`
        : t("requestLabel", lang),
      target: "REQUEST",
      index: 0,
      fields: form.parameters,
      isResponse: false,
    });
  }
  for (const r of form.positiveResponses) {
    opts.push({
      key: `POS:${r.index}`,
      label: `${t("positiveResponseShort", lang)} · ${r.shortName}`,
      target: "POSITIVE_RESPONSE",
      index: r.index,
      fields: r.parameters,
      isResponse: true,
    });
  }
  for (const r of form.negativeResponses) {
    opts.push({
      key: `NEG:${r.index}`,
      label: `${t("negativeResponseShort", lang)} · ${r.shortName}`,
      target: "NEGATIVE_RESPONSE",
      index: r.index,
      fields: r.parameters,
      isResponse: true,
    });
  }
  return opts;
}

function EncodeTab({
  options,
  selected,
  onSelectTarget,
  values,
  onChange,
  codedRequest,
  setCodedRequest,
  lastRequestHex,
  onEncode,
  encoding,
  result,
  error,
  onSendToDecode,
  onFillRandom,
}: {
  options: TargetOption[];
  selected: TargetOption;
  onSelectTarget: (key: string) => void;
  values: FormValues;
  onChange: (path: PathStep[], v: unknown) => void;
  codedRequest: string;
  setCodedRequest: (v: string) => void;
  lastRequestHex: string | null;
  onEncode: () => void;
  encoding: boolean;
  result: EncodeResult | null;
  error: string | null;
  onSendToDecode: (hex: string) => void;
  onFillRandom: (fields: ParamField[]) => void;
}) {
  const { lang } = useLang();

  if (options.length === 0) {
    return <p className="muted">{t("nothingToEncode", lang)}</p>;
  }

  return (
    <div className="codec-body">
      {/* Step 1: Select target */}
      <div className="step">
        <span className="step-num">1</span>
        <div className="step-body">
          <div className="step-title">{t("step1", lang)}</div>
          <div className="target-pills">
            {options.map((o) => (
              <button
                key={o.key}
                className={`target-pill${o.key === selected.key ? " active" : ""}`}
                onClick={() => onSelectTarget(o.key)}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Step 2: Fill parameters */}
      <div className="step">
        <span className="step-num">2</span>
        <div className="step-body">
          <div className="step-title">{t("step2", lang)}</div>

          {selected.isResponse && (
            <div className="param">
              <label>
                <span className="pname">{t("triggerRequest", lang)}</span>
                <span className="ptype">hex</span>
                {lastRequestHex && (
                  <button className="link" type="button" onClick={() => setCodedRequest(lastRequestHex)}>
                    {t("useLastRequest", lang)}
                  </button>
                )}
              </label>
              <input
                type="text"
                value={codedRequest}
                spellCheck={false}
                placeholder={t("triggerRequestPlaceholder", lang)}
                onChange={(e) => setCodedRequest(e.target.value)}
              />
              <span className="plong">{t("triggerRequestHint", lang)}</span>
            </div>
          )}

          {anyComplex(selected.fields) && (
            <div className="encode-hint">{t("complexHint", lang)}</div>
          )}

          {selected.fields.map((p) => (
            <FieldRow key={p.shortName} field={p} path={[p.shortName]} values={values} onChange={onChange} />
          ))}

          <div style={{ display: "flex", gap: 10, marginTop: 4 }}>
            <button type="button" className="btn-outline" onClick={() => onFillRandom(selected.fields)}>
              {t("randomFill", lang)}
            </button>
          </div>
        </div>
      </div>

      {/* Step 3: Generate */}
      <div className="step">
        <span className="step-num">3</span>
        <div className="step-body">
          <button className="primary" onClick={onEncode} disabled={encoding}>
            {encoding ? t("encodingLabel", lang) : t("generateResult", lang)}
          </button>

          {error && <div className="error-inline" style={{ marginTop: 10 }}>{error}</div>}

          {result && (
            <div className="encode-result">
              <div className="encode-result-label">
                {t("pduResult", lang)} · {result.byteLength} {t("bytes", lang)}
              </div>
              <code className="encode-result-hex">{formatHex(result.hex)}</code>
              <div className="encode-result-actions">
                <CopyResultBtn value={formatHex(result.hex)} label={t("copyHex", lang)} />
                {(() => {
                  const exported = {
                    target: selected.label,
                    values: (prune(values) as FormValues | undefined) ?? {},
                    hex: result.hex,
                    byteLength: result.byteLength,
                  };
                  return (
                    <>
                      <CopyResultBtn value={toJson(exported)} label={t("copyJson", lang)} />
                      <DownloadButton
                        filename={safeFilename(`${selected.key}-encode`, "encode")}
                        data={exported}
                        label={t("downloadJson", lang)}
                        title={t("downloadJson", lang)}
                      />
                    </>
                  );
                })()}
                <button className="result-link-btn" onClick={() => onSendToDecode(result.hex)}>
                  {t("sendToDecode", lang)}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function CopyResultBtn({ value, label }: { value: string; label: string }) {
  const { lang } = useLang();
  const [copied, setCopied] = useState(false);
  async function onCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch { /* clipboard blocked */ }
  }
  return (
    <button
      type="button"
      className={`result-action-btn${copied ? " copied" : ""}`}
      onClick={onCopy}
    >
      {copied ? t("copiedCheck", lang) : label}
    </button>
  );
}

interface RowProps {
  field: ParamField;
  path: PathStep[];
  values: FormValues;
  onChange: (path: PathStep[], v: unknown) => void;
}

function FieldRow({ field, path, values, onChange }: RowProps) {
  const { lang } = useLang();

  if (field.valueType === "STRUCT" && field.children) {
    return (
      <fieldset className="struct">
        <legend>
          <span className="pname">{field.shortName}</span>
          {field.required && <span className="preq">{t("required", lang)}</span>}
          <span className="ptype">{t("struct", lang)}</span>
        </legend>
        {field.children.map((child) => (
          <FieldRow
            key={child.shortName}
            field={child}
            path={[...path, child.shortName]}
            values={values}
            onChange={onChange}
          />
        ))}
      </fieldset>
    );
  }

  if ((field.valueType === "MUX" || field.valueType === "TABLE") && field.cases) {
    return <CaseRow field={field} path={path} values={values} onChange={onChange} />;
  }

  if (field.valueType === "LIST" && field.item) {
    return <ListRow field={field} path={path} values={values} onChange={onChange} />;
  }

  if (!field.editable) {
    return (
      <div className="param fixed-row">
        <span className="pname">{field.shortName}</span>
        <span className="ptype">{field.parameterType}</span>
        {field.fixedValue && (
          <span className="pfixed" title="Fixed value">= {field.fixedValue}</span>
        )}
        {field.note && <span className="pnote">{field.note}</span>}
      </div>
    );
  }

  return <ScalarRow field={field} path={path} values={values} onChange={onChange} />;
}

function ScalarRow({ field, path, values, onChange }: RowProps) {
  const { lang } = useLang();
  const value = (getAt(values, path) as string | undefined) ?? "";
  return (
    <div className="param">
      <label>
        <span className="pname">{field.shortName}</span>
        {field.required ? (
          <span className="preq">{t("required", lang)}</span>
        ) : (
          field.defaultValue != null && (
            <span className="pdefault">{t("defaultVal", lang)} {field.defaultValue}</span>
          )
        )}
        {field.unit && <span className="punit">{field.unit}</span>}
      </label>
      {field.options ? (
        <select value={value} onChange={(e) => onChange(path, e.target.value)}>
          <option value="">{field.required ? t("choose", lang) : t("defaultOption", lang)}</option>
          {field.options.map((o) => (
            <option key={o} value={o}>{o}</option>
          ))}
        </select>
      ) : (
        <input
          type="text"
          value={value}
          placeholder={placeholderFor(field)}
          onChange={(e) => onChange(path, e.target.value)}
        />
      )}
      {field.longName && <span className="plong">{field.longName}</span>}
    </div>
  );
}

function CaseRow({ field, path, values, onChange }: RowProps) {
  const { lang } = useLang();
  const cases = field.cases ?? [];
  const pair = getAt(values, path);
  const selectedName =
    Array.isArray(pair) && typeof pair[0] === "string" ? (pair[0] as string) : "";
  const chosen = cases.find((c) => c.shortName === selectedName);
  const kind = field.valueType === "TABLE" ? t("tableStruct", lang) : t("multiplexer", lang);

  return (
    <fieldset className="struct">
      <legend>
        <span className="pname">{field.shortName}</span>
        {field.required && <span className="preq">{t("required", lang)}</span>}
        <span className="ptype">{kind}</span>
      </legend>
      <div className="param">
        <label>
          <span className="pname">{field.valueType === "TABLE" ? t("rowLabel", lang) : t("caseLabel", lang)}</span>
        </label>
        <select
          value={selectedName}
          onChange={(e) => {
            const name = e.target.value;
            onChange(path, name ? [name, {}] : "");
          }}
        >
          <option value="">{t("choose", lang)}</option>
          {cases.map((c) => (
            <option key={c.shortName} value={c.shortName}>
              {c.longName ? `${c.shortName} · ${c.longName}` : c.shortName}
            </option>
          ))}
        </select>
        {field.longName && <span className="plong">{field.longName}</span>}
      </div>
      {chosen &&
        chosen.fields.map((sub) => (
          <FieldRow
            key={sub.shortName}
            field={sub}
            path={[...path, 1, sub.shortName]}
            values={values}
            onChange={onChange}
          />
        ))}
    </fieldset>
  );
}

function ListRow({ field, path, values, onChange }: RowProps) {
  const { lang } = useLang();
  const item = field.item;
  const raw = getAt(values, path);
  const items = Array.isArray(raw) ? (raw as unknown[]) : [];
  const fixed = field.fixedItems;
  const count = fixed != null ? fixed : items.length;

  function setItems(next: unknown[]) { onChange(path, next); }

  const indices = Array.from({ length: count }, (_, i) => i);

  return (
    <fieldset className="struct">
      <legend>
        <span className="pname">{field.shortName}</span>
        {field.required && <span className="preq">{t("required", lang)}</span>}
        <span className="ptype">
          {t("listType", lang)}{fixed != null ? ` · ${fixed} ${t("items", lang)}` : ""}
        </span>
      </legend>
      {indices.length === 0 && <span className="plong">{t("noItemsHint", lang)}</span>}
      {indices.map((i) =>
        item ? (
          <div className="list-item" key={i}>
            <div className="list-item-head">
              <span className="pname">#{i + 1}</span>
              {fixed == null && (
                <button type="button" className="link" onClick={() => setItems(items.filter((_, j) => j !== i))}>
                  {t("remove", lang)}
                </button>
              )}
            </div>
            {(item.children ?? []).map((sub) => (
              <FieldRow
                key={sub.shortName}
                field={sub}
                path={[...path, i, sub.shortName]}
                values={values}
                onChange={onChange}
              />
            ))}
          </div>
        ) : null,
      )}
      {fixed == null && (
        <div>
          <button type="button" className="link" onClick={() => setItems([...items, {}])}>
            {t("addItem", lang)}
          </button>
        </div>
      )}
    </fieldset>
  );
}

function DecodeTab({
  hexInput,
  setHexInput,
  requestHex,
  setRequestHex,
  scope,
  setScope,
  serviceName,
  onDecode,
  decoding,
  result,
  error,
}: {
  hexInput: string;
  setHexInput: (v: string) => void;
  requestHex: string;
  setRequestHex: (v: string) => void;
  scope: DecodeScope;
  setScope: (v: DecodeScope) => void;
  serviceName: string;
  onDecode: () => void;
  decoding: boolean;
  result: DecodeResult | null;
  error: string | null;
}) {
  const { lang } = useLang();
  const analysis = analyzeHex(hexInput);
  const decodeDisabled = decoding || analysis.empty || analysis.oddLength;
  const serviceScope = scope === "SERVICE";

  return (
    <div className="codec-body">
      <div className="step">
        <span className="step-num">1</span>
        <div className="step-body">
          <div className="step-title">{t("decodeScope", lang)}</div>
          <div className="segmented segmented-small">
            <button
              className={`segmented-btn${!serviceScope ? " active" : ""}`}
              onClick={() => setScope("LAYER")}
            >
              {t("scopeLayer", lang)}
            </button>
            <button
              className={`segmented-btn${serviceScope ? " active" : ""}`}
              onClick={() => setScope("SERVICE")}
            >
              {t("scopeService", lang)} ({serviceName})
            </button>
          </div>
        </div>
      </div>

      <div className="step">
        <span className="step-num">2</span>
        <div className="step-body">
          <div className="step-title">{t("pasteHex", lang)}</div>
          <textarea
            className="hex-input"
            value={hexInput}
            spellCheck={false}
            placeholder={t("decodeHexPlaceholder", lang)}
            onChange={(e) => setHexInput(e.target.value)}
          />
          {hexInput.trim() && (
            <div className="hex-preview">
              {analysis.empty ? (
                <span className="hex-warn">{t("noBytesYet", lang)}</span>
              ) : (
                <>
                  <span className="muted">
                    {analysis.bytes} {t("bytes", lang)}:{" "}
                  </span>
                  <code>{analysis.spaced}</code>
                  {analysis.oddLength && <span className="hex-warn">{t("oddHexWarning", lang)}</span>}
                  {analysis.stray && !analysis.oddLength && (
                    <span className="hex-warn">{t("nonHexIgnored", lang)}</span>
                  )}
                </>
              )}
            </div>
          )}
          {!serviceScope && (
            <>
              <label className="decode-label" style={{ marginTop: 10 }}>
                {t("triggerRequestLabel", lang)}
              </label>
              <input
                className="hex-input single"
                type="text"
                value={requestHex}
                spellCheck={false}
                placeholder={t("decodeRequestPlaceholder", lang)}
                onChange={(e) => setRequestHex(e.target.value)}
              />
            </>
          )}
        </div>
      </div>

      <div className="step">
        <span className="step-num">3</span>
        <div className="step-body">
          <button className="primary" onClick={onDecode} disabled={decodeDisabled}>
            {decoding
              ? t("decodingLabel", lang)
              : !serviceScope && requestHex.trim()
                ? t("decodeResponseLabel", lang)
                : t("decodeBtn", lang)}
          </button>

          {error && <div className="error-inline" style={{ marginTop: 10 }}>{error}</div>}

          {result && result.messages.length > 0 && (
            <div className="pdu-actions decode-actions" style={{ marginTop: 10 }}>
              <span className="muted">
                {result.messages.length}{" "}
                {result.messages.length === 1 ? t("messageSingular", lang) : t("messagesPlural", lang)}
              </span>
              <CopyButton value={toJson(result)} label={t("copyJson", lang)} title={t("copyJson", lang)} />
              <DownloadButton
                filename={safeFilename(`${serviceName}-decode`, "decode")}
                data={result}
                label={t("downloadJson", lang)}
                title={t("downloadJson", lang)}
              />
            </div>
          )}
          {result &&
            (result.messages.length === 0 ? (
              <p className="muted">{t("noDecodeMatch", lang)} {formatHex(result.hex)}.</p>
            ) : (
              result.messages.map((m, i) => (
                <div className="decoded" key={`${m.service}-${m.codingObject}-${i}`} style={{ marginTop: 10 }}>
                  <div className="decoded-header">
                    <span
                      className={`decoded-badge ${
                        m.codingObjectType === "POSITIVE" || m.codingObjectType === "RESPONSE"
                          ? "decoded-badge-positive"
                          : m.codingObjectType === "NEGATIVE" || m.codingObjectType === "GLOBAL_NEGATIVE"
                            ? "decoded-badge-negative"
                            : ""
                      }`}
                      style={
                        m.codingObjectType !== "POSITIVE" &&
                        m.codingObjectType !== "RESPONSE" &&
                        m.codingObjectType !== "NEGATIVE" &&
                        m.codingObjectType !== "GLOBAL_NEGATIVE"
                          ? { background: "var(--stat-bg)", color: "var(--stat-text)" }
                          : undefined
                      }
                    >
                      {m.codingObjectType}
                    </span>
                    <span className="decoded-svc">{m.service}</span>
                    <span className="muted">· {m.codingObject}</span>
                  </div>
                  {m.parameters.length === 0 ? (
                    <p className="muted">{t("noParams", lang)}</p>
                  ) : (
                    <div className="decoded-params">
                      {m.parameters.map((p) => (
                        <div className="decoded-param-row" key={p.name}>
                          <span className="decoded-param-name">
                            {p.name}
                            {p.bytePosition != null && (
                              <span className="muted" style={{ marginLeft: 6 }} title={offsetTitle(p)}>
                                {formatOffset(p)}
                              </span>
                            )}
                          </span>
                          <span className="decoded-param-value">
                            {p.value}
                            <CopyButton value={p.value} title={`Copy ${p.name}`} />
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))
            ))}
        </div>
      </div>
    </div>
  );
}

function formatOffset(p: DecodedParam): string {
  const parts: string[] = [];
  if (p.bytePosition != null) {
    parts.push(`@${p.bytePosition}${p.bitPosition ? "." + p.bitPosition : ""}`);
  }
  if (p.bitLength != null) {
    parts.push(`${p.bitLength}b`);
  }
  return parts.length > 0 ? parts.join(" ") : "—";
}

function offsetTitle(p: DecodedParam): string {
  const bytePart = p.bytePosition != null ? `byte ${p.bytePosition}` : "byte not fixed";
  const bitPart = `bit ${p.bitPosition ?? 0}`;
  const lenPart =
    p.bitLength != null ? `${p.bitLength} bit${p.bitLength === 1 ? "" : "s"}` : "length not fixed";
  return `${bytePart}, ${bitPart}, ${lenPart}`;
}

function placeholderFor(field: ParamField): string {
  switch (field.valueType) {
    case "INT": return "e.g. 18 or 0x12";
    case "FLOAT": return "e.g. 1.5";
    case "BYTES": return "hex bytes, e.g. 0a1b2c";
    default: return "value";
  }
}

function formatHex(hex: string): string {
  return hex.replace(/(..)/g, "$1 ").trim();
}

function anyComplex(fields: ParamField[]): boolean {
  return fields.some(
    (f) =>
      f.valueType === "COMPLEX" ||
      (f.children ? anyComplex(f.children) : false) ||
      (f.cases ? f.cases.some((c) => anyComplex(c.fields)) : false) ||
      (f.item?.children ? anyComplex(f.item.children) : false),
  );
}

export function analyzeHex(input: string): {
  spaced: string;
  bytes: number;
  empty: boolean;
  oddLength: boolean;
  stray: boolean;
} {
  const withoutPrefix = input.replace(/0[xX]/g, "");
  const cleaned = withoutPrefix.replace(/[^0-9a-fA-F]/g, "");
  const stray = withoutPrefix.replace(/[0-9a-fA-F\s]/g, "").length > 0;
  const oddLength = cleaned.length % 2 !== 0;
  return {
    spaced: cleaned.toUpperCase().replace(/(..)/g, "$1 ").trim(),
    bytes: Math.floor(cleaned.length / 2),
    empty: cleaned.length === 0,
    oddLength,
    stray,
  };
}

function getAt(values: unknown, path: PathStep[]): unknown {
  let cur: unknown = values;
  for (const key of path) {
    if (cur && typeof cur === "object") {
      cur = (cur as Record<PathStep, unknown>)[key];
    } else {
      return undefined;
    }
  }
  return cur;
}

function setAt(values: unknown, path: PathStep[], v: unknown): unknown {
  const [head, ...rest] = path;
  if (head === undefined) return v;
  if (typeof head === "number") {
    const arr = Array.isArray(values) ? [...(values as unknown[])] : [];
    arr[head] = setAt(arr[head], rest, v);
    return arr;
  }
  const obj = values && typeof values === "object" && !Array.isArray(values)
    ? { ...(values as Record<string, unknown>) }
    : {};
  obj[head] = setAt(obj[head], rest, v);
  return obj;
}

function generateRandomValues(fields: ParamField[]): FormValues {
  const result: FormValues = {};
  for (const field of fields) {
    if (!field.editable) continue;
    const value = randomValueFor(field);
    if (value !== undefined) result[field.shortName] = value;
  }
  return result;
}

function randomValueFor(field: ParamField): unknown {
  if (!field.editable) return undefined;
  if (field.valueType === "STRUCT" && field.children) return generateRandomValues(field.children);
  if ((field.valueType === "MUX" || field.valueType === "TABLE") && field.cases && field.cases.length > 0) {
    const chosen = field.cases[Math.floor(Math.random() * field.cases.length)];
    const content = chosen.fields.length > 0 ? generateRandomValues(chosen.fields) : {};
    return [chosen.shortName, content];
  }
  if (field.valueType === "LIST" && field.item) {
    const count = field.fixedItems ?? 1;
    const items: unknown[] = [];
    for (let i = 0; i < count; i++) {
      items.push(field.item.children ? generateRandomValues(field.item.children) : {});
    }
    return items;
  }
  if (field.options && field.options.length > 0) {
    return field.options[Math.floor(Math.random() * field.options.length)];
  }
  if (field.defaultValue != null) return field.defaultValue;
  switch (field.valueType) {
    case "INT": return String(Math.floor(Math.random() * 256));
    case "FLOAT": return (Math.random() * 100).toFixed(2);
    case "TEXT": return "test";
    case "BYTES": return randomHexBytes(Math.floor(Math.random() * 4) + 1);
    default: return undefined;
  }
}

function randomHexBytes(count: number): string {
  return Array.from({ length: count }, () =>
    Math.floor(Math.random() * 256).toString(16).padStart(2, "0"),
  ).join("");
}

function prune(value: unknown): unknown {
  if (typeof value === "string") return value.trim() === "" ? undefined : value;
  if (Array.isArray(value)) {
    const out = value.map((v) => prune(v));
    return out.some((v) => v !== undefined)
      ? out.map((v) => (v === undefined ? {} : v))
      : undefined;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const pruned = prune(v);
      if (pruned !== undefined) out[k] = pruned;
    }
    return Object.keys(out).length === 0 ? undefined : out;
  }
  return value;
}
