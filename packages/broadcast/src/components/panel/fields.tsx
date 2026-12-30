import * as React from "react";

import Icon from "../Icon";
import { IconButton, SelectBox } from "../shared.styles";
import {
  Channel,
  Check,
  ChoiceButton,
  Choices,
  Field,
  Note,
  PageRow,
  Pages,
  Segment,
  Segments,
} from "./styles";

/**
 * The rows of a panel. They know what a setting looks like and nothing about what it does, so any
 * screen can put its own settings together from them.
 */
export interface Option<T> {
  value: T;
  label: string;
  disabled?: boolean;
}

interface SelectProps<T> {
  label: string;
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
  /** What the choice does, in a line below it. */
  hint?: string;
  "data-testid"?: string;
}

/** One of several, behind a list. */
export const SelectField = <T extends string | number>({
  label,
  value,
  options,
  onChange,
  hint,
  "data-testid": testId,
}: SelectProps<T>): React.ReactElement => {
  const id = React.useId();
  return (
    <>
      <Field>
        {label}
        <SelectBox
          value={value}
          data-testid={testId}
          aria-describedby={hint ? id : undefined}
          onChange={({ target }) => {
            const chosen = options.find((option) => String(option.value) === target.value);
            if (chosen) onChange(chosen.value);
          }}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
        </SelectBox>
      </Field>
      {hint && <Note id={id}>{hint}</Note>}
    </>
  );
};

interface SwitchProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

/** On or off. */
export const SwitchField: React.FunctionComponent<SwitchProps> = ({ label, checked, onChange }) => (
  <Check>
    {label}
    <input type="checkbox" checked={checked} onChange={({ target }) => onChange(target.checked)} />
  </Check>
);

interface SliderProps {
  label: string;
  /** From 0 to 1, as it is heard. */
  volume: number;
  disabled?: boolean;
  onVolume: (volume: number) => void;
  mute: { label: string; pressed?: boolean; disabled?: boolean; onClick: () => void };
}

/** How loud something is, with a button that silences it. */
export const VolumeField: React.FunctionComponent<SliderProps> = ({
  label,
  volume,
  disabled,
  onVolume,
  mute,
}) => (
  <Channel>
    <span>{label}</span>
    <input
      type="range"
      min={0}
      max={100}
      step={5}
      disabled={disabled}
      value={Math.round(volume * 100)}
      onChange={({ target }) => onVolume(Number(target.value) / 100)}
      aria-label={`${label} volume`}
    />
    <IconButton
      type="button"
      disabled={mute.disabled}
      aria-pressed={mute.pressed}
      aria-label={mute.label}
      onClick={mute.onClick}
    >
      <Icon name={volume === 0 ? "mute" : "sound"} />
    </IconButton>
  </Channel>
);

interface ChoiceProps<T> {
  /** What is chosen here, for screen readers. */
  label: string;
  value: T;
  options: readonly (Option<T> & { detail?: string })[];
  onChange: (value: T) => void;
}

/** Two or three short words side by side. */
export const SegmentField = <T extends string | boolean>({
  label,
  value,
  options,
  onChange,
}: ChoiceProps<T>): React.ReactElement => (
  <Segments role="group" aria-label={label}>
    {options.map((option) => (
      <Segment
        key={option.label}
        type="button"
        aria-pressed={option.value === value}
        onClick={() => onChange(option.value)}
      >
        {option.label}
      </Segment>
    ))}
  </Segments>
);

/** All the choices in sight, two in a row, or one with what it means. */
export const ChoiceField = <T extends string>({
  label,
  value,
  options,
  onChange,
}: ChoiceProps<T>): React.ReactElement => (
  <Choices role="group" aria-label={label} $isList={options.some(({ detail }) => detail)}>
    {options.map((option) => (
      <ChoiceButton
        key={option.value}
        type="button"
        aria-pressed={option.value === value}
        onClick={() => onChange(option.value)}
      >
        {option.label}
        {option.detail && <span>{option.detail}</span>}
      </ChoiceButton>
    ))}
  </Choices>
);

interface PageListProps<P extends string> {
  /** `now` says what is chosen or found on the page. */
  pages: readonly { name: P; title: string; now: string }[];
  onPage: (page: P) => void;
}

/** The ways to the second pages. `usePages` brings the focus back to them. */
export const PageList = <P extends string>({
  pages,
  onPage,
}: PageListProps<P>): React.ReactElement => (
  <Pages>
    {pages.map(({ name, title, now }) => (
      <li key={name}>
        <PageRow type="button" data-page={name} onClick={() => onPage(name)}>
          <strong>{title}</strong>
          <span>{now}</span>
        </PageRow>
      </li>
    ))}
  </Pages>
);
