"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { SEARCH_MIN, type SearchGroup } from "@/lib/admin/search-rules";

/*
  Top-bar global search for the console shell (admin and Verify). Always
  visible (non-technical users find it without a shortcut); Cmd/Ctrl-K focuses
  it for everyone else. Typing queries `endpoint` (/api/admin/search or
  /api/board/search) (debounced, stale requests aborted) and shows
  grouped results in an ARIA combobox: arrow keys move, Enter opens, Esc closes.
*/

type Status = "idle" | "loading" | "done" | "error";

const DEBOUNCE_MS = 200;

export type ConsoleSearchConfig = {
  endpoint: string;
  placeholder: string;
  /** Shown before the user has typed enough to search. */
  hint: string;
  /** Extra advice after "Nothing matches". */
  noMatchHint?: string;
};

export function ConsoleSearch({ endpoint, placeholder, hint, noMatchHint }: ConsoleSearchConfig) {
  const router = useRouter();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [groups, setGroups] = useState<SearchGroup[]>([]);
  const [active, setActive] = useState(-1);

  const flat = groups.flatMap((g) => g.results);
  const trimmed = q.trim();

  // Cmd/Ctrl-K from anywhere on an admin page.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
        setOpen(true);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // Close on a click outside the box.
  useEffect(() => {
    function onDown(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  // Debounced fetch; an aborted request never overwrites a newer one.
  useEffect(() => {
    if (trimmed.length < SEARCH_MIN) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setStatus("loading");
      try {
        const res = await fetch(`${endpoint}?${new URLSearchParams({ q: trimmed })}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as { groups: SearchGroup[] };
        setGroups(body.groups);
        setActive(body.groups.length > 0 ? 0 : -1);
        setStatus("done");
      } catch (err) {
        if ((err as Error).name !== "AbortError") setStatus("error");
      }
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [trimmed, endpoint]);

  function go(href: string) {
    setOpen(false);
    setQ("");
    setGroups([]);
    setActive(-1);
    setStatus("idle");
    inputRef.current?.blur();
    router.push(href);
  }

  function onChange(value: string) {
    setQ(value);
    setOpen(true);
    if (value.trim().length < SEARCH_MIN) {
      setGroups([]);
      setActive(-1);
      setStatus("idle");
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      setOpen(false);
      inputRef.current?.blur();
      return;
    }
    if (!open || flat.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (i + 1) % flat.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (i <= 0 ? flat.length - 1 : i - 1));
    } else if (e.key === "Enter" && active >= 0) {
      e.preventDefault();
      go(flat[active].href);
    }
  }

  const showPanel = open && (trimmed.length > 0 || status !== "idle");
  const optionId = (i: number) => `${listId}-opt-${i}`;
  let index = -1;

  return (
    <div className="search-wrap" ref={wrapRef}>
      <label className="top-search">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#8DA3BC" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        <span className="sr-only">{placeholder}</span>
        <input
          ref={inputRef}
          type="search"
          value={q}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
          role="combobox"
          aria-expanded={showPanel}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showPanel && active >= 0 ? optionId(active) : undefined}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
        />
        <span className="kbd-hint" aria-hidden="true">Cmd K</span>
      </label>

      {showPanel ? (
        <div className="search-results" id={listId} role="listbox" aria-label="Search results">
          {trimmed.length < SEARCH_MIN ? (
            <p className="search-empty">
              {hint}
            </p>
          ) : status === "error" ? (
            <p className="search-empty">Search failed. Try again in a moment.</p>
          ) : status === "loading" && flat.length === 0 ? (
            <p className="search-empty">Searching&hellip;</p>
          ) : flat.length === 0 && status === "done" ? (
            <p className="search-empty">
              Nothing matches &ldquo;{trimmed}&rdquo;.{noMatchHint ? ` ${noMatchHint}` : ""}
            </p>
          ) : (
            groups.map((g) => (
              <div key={g.key} className="search-group" role="group" aria-label={g.label}>
                <div className="search-group-label">{g.label}</div>
                {g.results.map((r) => {
                  index += 1;
                  const i = index;
                  return (
                    <a
                      key={`${g.key}-${r.id}`}
                      id={optionId(i)}
                      href={r.href}
                      role="option"
                      aria-selected={i === active}
                      className="search-item"
                      onMouseEnter={() => setActive(i)}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                        e.preventDefault();
                        go(r.href);
                      }}
                    >
                      <span className="search-item-copy">
                        <span className="search-item-title">{r.title}</span>
                        {r.meta ? <span className="search-item-meta">{r.meta}</span> : null}
                      </span>
                      {r.tag ? <span className={`tag tag-${r.tag.tone}`}>{r.tag.label}</span> : null}
                    </a>
                  );
                })}
              </div>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}
