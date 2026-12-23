import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import type { LessonSectionType } from '../../types/domain';

const SUPERSCRIPTS: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
};

const SUBSCRIPTS: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
};

/**
 * Formats mathematical and scientific ASCII notations cleanly into Unicode
 * while keeping Tamil, English, and mixed-language text fully intact.
 * Examples:
 *  - x^2 -> x²
 *  - H_2O -> H₂O, CO_2 -> CO₂
 *  - sqrt(b^2 - 4ac) -> √(b² - 4ac)
 *  - +- -> ±, -> -> →, <= -> ≤, >= -> ≥
 */
export function formatMathScienceText(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/sqrt\s*\(/gi, '√(')
    .replace(/\+\-/g, '±')
    .replace(/->/g, '→')
    .replace(/<=/g, '≤')
    .replace(/>=/g, '≥')
    .replace(/!=/g, '≠')
    .replace(/\^([0-9+-]+)/g, (_m, exp: string) =>
      exp
        .split('')
        .map((ch) => SUPERSCRIPTS[ch] ?? ch)
        .join(''),
    )
    .replace(/_([0-9]+)/g, (_m, sub: string) =>
      sub
        .split('')
        .map((ch) => SUBSCRIPTS[ch] ?? ch)
        .join(''),
    );
}

function renderPipeTable(lines: string[], borderColor: string, bg: string, textColor: string, keyPrefix: string) {
  const rows = lines
    .filter((l) => !/^\|?\s*[-:]+\s*\|/.test(l))
    .map((l) =>
      l
        .split('|')
        .map((cell) => cell.trim())
        .filter((cell, idx, arr) => !(cell === '' && (idx === 0 || idx === arr.length - 1))),
    )
    .filter((r) => r.length > 0);

  if (rows.length === 0) return null;

  return (
    <View key={keyPrefix} style={[styles.tableWrap, { borderColor }]}>
      {rows.map((cells, rIdx) => (
        <View
          key={`${keyPrefix}-r-${rIdx}`}
          style={[
            styles.tableRow,
            {
              backgroundColor: rIdx === 0 ? bg : 'transparent',
              borderBottomWidth: rIdx < rows.length - 1 ? 1 : 0,
              borderBottomColor: borderColor,
            },
          ]}
        >
          {cells.map((cell, cIdx) => (
            <Text
              key={`${keyPrefix}-c-${rIdx}-${cIdx}`}
              style={[
                typography.caption,
                {
                  flex: 1,
                  color: textColor,
                  fontWeight: rIdx === 0 ? '700' : '400',
                  paddingVertical: 6,
                  paddingHorizontal: 8,
                },
              ]}
            >
              {formatMathScienceText(cell)}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

export const RichContentRenderer: React.FC<{
  sectionType: LessonSectionType;
  content: string;
  diagramUrl?: string | null;
}> = ({ sectionType, content, diagramUrl }) => {
  const { palette } = useTheme();
  const formatted = formatMathScienceText(content);

  if (sectionType === 'FORMULA') {
    return (
      <View style={{ gap: spacing.sm }}>
        <View style={[styles.formulaBox, { backgroundColor: palette.accentSoft, borderColor: palette.accent }]}>
          <Text style={[typography.h3, { color: palette.textPrimary, fontWeight: '700', lineHeight: 28 }]}>
            {formatted}
          </Text>
        </View>
        {diagramUrl ? (
          <Image source={{ uri: diagramUrl }} style={styles.diagram} resizeMode="contain" />
        ) : null}
      </View>
    );
  }

  if (sectionType === 'STEP_SOLUTION' || sectionType === 'WORKED_EXAMPLE') {
    const lines = formatted
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    return (
      <View style={{ gap: 6 }}>
        {lines.map((line, idx) => (
          <View
            key={idx}
            style={[styles.stepRow, { backgroundColor: palette.surface, borderColor: palette.border }]}
          >
            <View style={[styles.stepIndex, { backgroundColor: palette.accent }]}>
              <Text style={[typography.caption, { color: palette.accentText, fontWeight: '700' }]}>
                {idx + 1}
              </Text>
            </View>
            <Text style={[typography.body, { color: palette.textPrimary, flex: 1 }]}>{line}</Text>
          </View>
        ))}
        {diagramUrl ? (
          <Image source={{ uri: diagramUrl }} style={styles.diagram} resizeMode="contain" />
        ) : null}
      </View>
    );
  }

  if (sectionType === 'EXPERIMENT' || sectionType === 'OBSERVATION') {
    const rawLines = content.split('\n').map((l) => l.trim());
    const blocks: React.ReactNode[] = [];
    let tableBuffer: string[] = [];

    const flushTable = (idx: number) => {
      if (tableBuffer.length > 0) {
        const rendered = renderPipeTable(
          tableBuffer,
          palette.border,
          palette.accentSoft,
          palette.textPrimary,
          `tbl-${idx}`,
        );
        if (rendered) blocks.push(rendered);
        tableBuffer = [];
      }
    };

    rawLines.forEach((line, idx) => {
      if (line.includes('|')) {
        tableBuffer.push(line);
      } else {
        flushTable(idx);
        if (line) {
          blocks.push(
            <Text key={`ln-${idx}`} style={[typography.body, { color: palette.textPrimary }]}>
              {formatMathScienceText(line)}
            </Text>,
          );
        }
      }
    });
    flushTable(rawLines.length);

    return (
      <View style={{ gap: 6 }}>
        {blocks}
        {diagramUrl ? (
          <Image source={{ uri: diagramUrl }} style={styles.diagram} resizeMode="contain" />
        ) : null}
      </View>
    );
  }

  if (sectionType === 'DEFINITION' || sectionType === 'SUMMARY') {
    return (
      <View style={{ gap: spacing.sm }}>
        <View
          style={[
            styles.calloutBox,
            { backgroundColor: palette.surfaceMuted, borderLeftColor: palette.accent },
          ]}
        >
          <Text style={[typography.body, { color: palette.textPrimary, lineHeight: 22 }]}>{formatted}</Text>
        </View>
        {diagramUrl ? (
          <Image source={{ uri: diagramUrl }} style={styles.diagram} resizeMode="contain" />
        ) : null}
      </View>
    );
  }

  return (
    <View style={{ gap: spacing.sm }}>
      <Text style={[typography.body, { color: palette.textPrimary, lineHeight: 22 }]}>{formatted}</Text>
      {diagramUrl ? (
        <Image source={{ uri: diagramUrl }} style={styles.diagram} resizeMode="contain" />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  formulaBox: {
    borderWidth: 1.5,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 10,
    borderWidth: 1,
    borderRadius: radii.md,
  },
  stepIndex: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  calloutBox: {
    borderLeftWidth: 4,
    borderRadius: radii.sm,
    padding: spacing.md,
  },
  tableWrap: {
    borderWidth: 1,
    borderRadius: radii.sm,
    overflow: 'hidden',
  },
  tableRow: {
    flexDirection: 'row',
  },
  diagram: {
    width: '100%',
    height: 200,
    borderRadius: radii.md,
  },
});
