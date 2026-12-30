import * as React from "react";

import {
  ControlLabel,
  ControlRow,
  covering,
  ring,
  Swatch,
  SwatchDot,
  SwatchRow,
  Tick,
} from "@gumlark/blipit-components/game/TeamEditor/controlStyles";
import Icon from "@shared/components/Icon";
import styled, { css } from "styled-components";

const Title = styled(ControlLabel)`
  width: auto;
  min-width: 84px;
`;

/** Asks for 44px a color. Where the label leaves less than that, the strip goes below it. */
const Strip = styled(SwatchRow)<{ $count: number; $isBelow: boolean }>`
  flex-basis: ${({ $count, $isBelow, theme }) =>
    $isBelow ? "100%" : `min(100%, calc(${theme.sizes.btnLg} * ${$count}))`};
`;

/** Beside the label, or below it as a pair where the two don't fit. */
const NamedChoices = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing.s6};
  margin-left: auto;
`;

const Words = styled.span`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.s6};
  min-height: ${({ theme }) => theme.sizes.btnLg};
  padding: 0 ${({ theme }) => theme.spacing.s7};
  color: ${({ theme }) => theme.colors.textLink};
  border: 1px solid ${({ theme }) => theme.colors.borderForm};
  border-radius: ${({ theme }) => theme.radii.lg};
  font-size: ${({ theme }) => theme.fontSizes.md};
`;

const chosen = css`
  ${Words} {
    color: ${({ theme }) => theme.colors.textPrimary};
    background: ${({ theme }) => theme.colors.borderCard};
    border-color: ${({ theme }) => theme.colors.accentPrimary};
    box-shadow: inset 0 0 0 1px ${({ theme }) => theme.colors.accentPrimary};
  }

  ${Tick} {
    display: grid;
  }
`;

/** A choice in words. A color input is never `:checked`, so the choice is handed in. */
const NamedChoice = styled.label<{ $isChosen: boolean }>`
  position: relative;

  > input {
    ${covering}
  }

  > :focus-visible ~ ${Words} {
    ${ring}
  }

  ${({ $isChosen }) => $isChosen && chosen}
`;

const Dot = styled(SwatchDot)`
  flex: none;
  width: 16px;
`;

const EVERY_COLOR = "conic-gradient(#e5484d, #f5a623, #f8e71c, #46a758, #0091ff, #8e4ec6, #e5484d)";

const Check: React.FunctionComponent = () => (
  <Tick>
    <Icon name="check" size={14} />
  </Tick>
);

type Props<T extends string | undefined> = {
  label: string;
  /** Undefined stands for the natural color. */
  value: T | string;
  options: readonly { value: string; label: string; color: string }[];
  onChange: (value: T | string) => void;
  /** Lets any other color be picked too. */
  anyColor?: boolean;
} & (undefined extends T
  ? {
      /** The color that comes by itself, and what to call it. */
      natural: { label: string; color: string };
    }
  : { natural?: undefined });

/** Colors to pick from, each with a name for people who can't tell them apart. */
export const SwatchesRow = <T extends string | undefined = string>({
  label,
  value,
  options,
  onChange,
  anyColor = false,
  natural,
}: Props<T>): React.ReactElement => {
  const id = React.useId();
  const isNatural = value === undefined;
  const isOther = !isNatural && !options.some((option) => option.value === value);
  const hasNamed = Boolean(natural) || anyColor;
  return (
    <ControlRow role="group" aria-labelledby={id}>
      <Title as="span" id={id}>
        {label}
      </Title>
      {hasNamed && (
        <NamedChoices>
          {natural && (
            <NamedChoice $isChosen={isNatural}>
              <input
                type="radio"
                name={id}
                checked={isNatural}
                onChange={() => onChange(undefined as T)}
              />
              <Words>
                <Dot $color={natural.color} />
                {natural.label}
              </Words>
              <Check />
            </NamedChoice>
          )}
          {anyColor && (
            <NamedChoice $isChosen={isOther}>
              <input
                type="color"
                value={value ?? natural?.color}
                aria-label={`${label}, any color${isOther ? ", chosen" : ""}`}
                onChange={(event) => onChange(event.target.value)}
              />
              <Words>
                <Dot $color={isOther ? value : EVERY_COLOR} />
                Any color
              </Words>
              <Check />
            </NamedChoice>
          )}
        </NamedChoices>
      )}
      <Strip $isBelow={hasNamed} $count={options.length}>
        {options.map((option) => (
          <Swatch key={option.value} title={option.label}>
            <input
              type="radio"
              name={id}
              value={option.value}
              checked={option.value === value}
              aria-label={option.label}
              onChange={() => onChange(option.value)}
            />
            <SwatchDot $color={option.color} />
            <Check />
          </Swatch>
        ))}
      </Strip>
    </ControlRow>
  );
};
