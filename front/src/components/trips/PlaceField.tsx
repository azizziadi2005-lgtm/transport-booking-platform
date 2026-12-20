"use client";
import { useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { MapPin, X } from "lucide-react";

export type PlaceOption = { name: string; upcoming: number };

/** Lower-case and strip accents, so "gabes" finds "Gabès". */
export const normalizePlace = (value: string) =>
  value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/**
 * Ranks places for what was typed: names starting with it first ("T" → Tunis, Tozeur),
 * then names with a word starting with it ("Sidi Bouzid" for "B"), then names containing it.
 */
function rankPlaces(options: PlaceOption[], query: string) {
  const q = normalizePlace(query);
  const byBusiest = (a: PlaceOption, b: PlaceOption) => b.upcoming - a.upcoming || a.name.localeCompare(b.name, "fr");
  if (!q) return [...options].sort(byBusiest);
  const scored = options
    .map((option) => {
      const name = normalizePlace(option.name);
      const score = name.startsWith(q) ? 0 : name.split(/[\s\-']+/).some((word) => word.startsWith(q)) ? 1 : name.includes(q) ? 2 : -1;
      return { option, score };
    })
    .filter((item) => item.score >= 0);
  scored.sort((a, b) => a.score - b.score || a.option.name.localeCompare(b.option.name, "fr"));
  return scored.map((item) => item.option);
}

/** Bolds the part of `name` that matches the query (accent-insensitive). */
function highlight(name: string, query: string): ReactNode {
  const q = normalizePlace(query);
  if (!q) return name;
  const index = normalizePlace(name).indexOf(q);
  if (index < 0) return name;
  return <>{name.slice(0, index)}<mark>{name.slice(index, index + q.length)}</mark>{name.slice(index + q.length)}</>;
}

export function PlaceField({ id, label, placeholder, value, onChange, options, heading, iconColor }: {
  id: string;
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  options: PlaceOption[];
  /** Title above the suggestions, e.g. "Destinations depuis Tunis". */
  heading: string;
  iconColor: string;
}) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const matches = useMemo(() => rankPlaces(options, value).slice(0, 8), [options, value]);
  const exact = matches.length === 1 && normalizePlace(matches[0].name) === normalizePlace(value);
  const showList = open && !exact;

  function choose(option: PlaceOption) {
    onChange(option.name);
    setOpen(false);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) setOpen(true);
      else setActive((index) => Math.min(index + 1, matches.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter" && showList && matches[active]) {
      event.preventDefault(); // pick the suggestion instead of submitting the search
      choose(matches[active]);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
    } else if (event.key === "Tab" && showList && value.trim() && matches[active]) {
      choose(matches[active]); // typing "Tu" then Tab completes "Tunis"
    }
  }

  return (
    <div className="field">
      <label className="label" htmlFor={id}>{label}</label>
      <div className="place-field">
        <MapPin size={16} className="place-field-icon" style={{ color: iconColor }} aria-hidden="true" />
        <input
          ref={inputRef}
          id={id}
          className="input"
          placeholder={placeholder}
          value={value}
          autoComplete="off"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showList}
          aria-controls={listId}
          aria-activedescendant={showList && matches[active] ? `${listId}-${active}` : undefined}
          onChange={(event) => { onChange(event.target.value); setOpen(true); setActive(0); }}
          onFocus={() => { setOpen(true); setActive(0); }}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
        />
        {value ? (
          <button
            type="button"
            className="place-field-clear"
            aria-label={`Effacer ${label.toLowerCase()}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => { onChange(""); setOpen(true); inputRef.current?.focus(); }}
          >
            <X size={14} />
          </button>
        ) : null}
        {showList ? (
          <div className="place-menu">
            <div className="place-menu-heading">{value.trim() ? `Villes pour « ${value.trim()} »` : heading}</div>
            <ul id={listId} role="listbox" aria-label={label}>
              {matches.length ? matches.map((option, index) => (
                <li
                  key={option.name}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={index === active}
                  className={`place-option${index === active ? " is-active" : ""}`}
                  onMouseDown={(event) => event.preventDefault()} // keep focus so blur does not close first
                  onMouseEnter={() => setActive(index)}
                  onClick={() => choose(option)}
                >
                  <MapPin size={15} aria-hidden="true" />
                  <span className="place-option-name">{highlight(option.name, value)}</span>
                  <span className="place-option-meta">
                    {option.upcoming ? `${option.upcoming} départ${option.upcoming > 1 ? "s" : ""}` : "Aucun départ à venir"}
                  </span>
                </li>
              )) : (
                <li className="place-empty" role="presentation">Aucune ville ne correspond. Essayez une autre orthographe.</li>
              )}
            </ul>
          </div>
        ) : null}
      </div>
    </div>
  );
}
