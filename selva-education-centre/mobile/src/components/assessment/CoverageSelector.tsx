import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import { AppBadge } from '../ui/Primitives';
import { lessonsApi } from '../../api/endpoints';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';
import type { AssessmentCoverageType, AssessmentVisibilityScope } from '../../types/domain';

export interface CoverageValue {
  coverageType: AssessmentCoverageType;
  visibilityScope: AssessmentVisibilityScope;
  lessonIds: string[];
  chapterIds: string[];
  unitIds: string[];
}

const COVERAGE_TYPES: Array<{ key: AssessmentCoverageType; label: string }> = [
  { key: 'SUBJECT_WIDE', label: 'Subject-Wide' },
  { key: 'SINGLE_LESSON', label: '1 Lesson' },
  { key: 'MULTI_LESSON', label: 'Multi-Lesson' },
  { key: 'CHAPTER', label: 'Chapter' },
  { key: 'UNIT', label: 'Unit' },
];

const VISIBILITY_SCOPES: Array<{ key: AssessmentVisibilityScope; label: string }> = [
  { key: 'BOTH', label: 'Both (Recommended)' },
  { key: 'LESSON_ONLY', label: 'Lesson Only' },
  { key: 'GLOBAL_ONLY', label: 'Global Only' },
];

export const CoverageSelector: React.FC<{
  gradeId: string;
  subjectId: string;
  value: CoverageValue;
  hasExistingQuestions?: boolean;
  onChange: (next: CoverageValue) => void;
}> = ({ gradeId, subjectId, value, hasExistingQuestions = false, onChange }) => {
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const [changedAfterQuestions, setChangedAfterQuestions] = useState(false);

  const { data: hierarchy, isLoading } = useQuery({
    queryKey: ['lesson-hierarchy', gradeId, subjectId],
    enabled: Boolean(gradeId && subjectId),
    queryFn: () => lessonsApi.getHierarchy({ gradeId, subjectId }),
  });

  const { units, chapters, lessons } = useMemo(() => {
    const unitList: Array<{ id: string; label: string }> = [];
    const chapterList: Array<{ id: string; label: string; unitLabel: string }> = [];
    const lessonList: Array<{ id: string; label: string; chapterLabel: string }> = [];

    if (Array.isArray(hierarchy)) {
      for (const syl of hierarchy) {
        for (const u of syl.units ?? []) {
          const uLabel = pickLocalized(lang, u.titleEn, u.titleTa);
          unitList.push({ id: u.id, label: uLabel });
          for (const ch of u.chapters ?? []) {
            const cLabel = pickLocalized(lang, ch.titleEn, ch.titleTa);
            chapterList.push({ id: ch.id, label: cLabel, unitLabel: uLabel });
            for (const les of ch.lessons ?? []) {
              lessonList.push({
                id: les.id,
                label: pickLocalized(lang, les.titleEn, les.titleTa),
                chapterLabel: cLabel,
              });
            }
          }
        }
      }
    }
    return { units: unitList, chapters: chapterList, lessons: lessonList };
  }, [hierarchy, lang]);

  const emitChange = (next: CoverageValue) => {
    if (hasExistingQuestions) {
      setChangedAfterQuestions(true);
    }
    onChange(next);
  };

  const handleSelectCoverageType = (nextType: AssessmentCoverageType) => {
    emitChange({
      ...value,
      coverageType: nextType,
      lessonIds: nextType === 'SINGLE_LESSON' ? value.lessonIds.slice(0, 1) : nextType === 'MULTI_LESSON' ? value.lessonIds : [],
      chapterIds: nextType === 'CHAPTER' ? value.chapterIds : [],
      unitIds: nextType === 'UNIT' ? value.unitIds : [],
    });
  };

  const toggleLesson = (id: string) => {
    if (value.coverageType === 'SINGLE_LESSON') {
      emitChange({ ...value, lessonIds: value.lessonIds[0] === id ? [] : [id] });
      return;
    }
    const exists = value.lessonIds.includes(id);
    emitChange({
      ...value,
      lessonIds: exists ? value.lessonIds.filter((x) => x !== id) : [...value.lessonIds, id],
    });
  };

  const toggleChapter = (id: string) => {
    const exists = value.chapterIds.includes(id);
    emitChange({
      ...value,
      chapterIds: exists ? value.chapterIds.filter((x) => x !== id) : [...value.chapterIds, id],
    });
  };

  const toggleUnit = (id: string) => {
    const exists = value.unitIds.includes(id);
    emitChange({
      ...value,
      unitIds: exists ? value.unitIds.filter((x) => x !== id) : [...value.unitIds, id],
    });
  };

  const summaryText = useMemo(() => {
    switch (value.coverageType) {
      case 'SINGLE_LESSON': {
        const picked = lessons.find((l) => l.id === value.lessonIds[0]);
        return picked ? `Lesson: ${picked.label}` : 'Select 1 lesson';
      }
      case 'MULTI_LESSON':
        return value.lessonIds.length > 0
          ? `${value.lessonIds.length} lesson(s) selected`
          : 'Select 1 or more lessons';
      case 'CHAPTER':
        return value.chapterIds.length > 0
          ? `${value.chapterIds.length} chapter(s) selected`
          : 'Select 1 or more chapters';
      case 'UNIT':
        return value.unitIds.length > 0
          ? `${value.unitIds.length} unit(s) selected`
          : 'Select 1 or more units';
      case 'SUBJECT_WIDE':
      default:
        return 'Entire subject';
    }
  }, [value, lessons]);

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={[typography.caption, { color: palette.textSecondary, fontWeight: '700' }]}>
          Coverage Type
        </Text>
        <AppBadge label={summaryText} />
      </View>

      <View style={styles.chipRow}>
        {COVERAGE_TYPES.map((ct) => {
          const active = value.coverageType === ct.key;
          return (
            <Pressable
              key={ct.key}
              onPress={() => handleSelectCoverageType(ct.key)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? palette.accent : palette.surface,
                  borderColor: active ? palette.accent : palette.border,
                },
              ]}
            >
              <Text style={[typography.caption, { color: active ? palette.accentText : palette.textPrimary }]}>
                {ct.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {value.coverageType === 'SINGLE_LESSON' || value.coverageType === 'MULTI_LESSON' ? (
        <View style={styles.subBlock}>
          <Text style={[typography.caption, { color: palette.textSecondary }]}>
            {value.coverageType === 'SINGLE_LESSON' ? 'Select 1 Lesson:' : 'Select Lessons:'}
          </Text>
          {isLoading ? (
            <Text style={[typography.caption, { color: palette.textSecondary }]}>Loading lessons...</Text>
          ) : lessons.length === 0 ? (
            <Text style={[typography.caption, { color: palette.textSecondary }]}>
              No lessons found for this class and subject yet.
            </Text>
          ) : (
            <View style={styles.chipRow}>
              {lessons.map((l) => {
                const picked = value.lessonIds.includes(l.id);
                return (
                  <Pressable
                    key={l.id}
                    onPress={() => toggleLesson(l.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: picked ? palette.accentSoft : palette.surface,
                        borderColor: picked ? palette.accent : palette.border,
                      },
                    ]}
                  >
                    <Text style={[typography.caption, { color: picked ? palette.accent : palette.textPrimary, fontWeight: picked ? '700' : '400' }]}>
                      {picked ? '✓ ' : ''}{l.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>
      ) : null}

      {value.coverageType === 'CHAPTER' ? (
        <View style={styles.subBlock}>
          <Text style={[typography.caption, { color: palette.textSecondary }]}>Select Chapters:</Text>
          {isLoading ? (
            <Text style={[typography.caption, { color: palette.textSecondary }]}>Loading chapters...</Text>
          ) : chapters.length === 0 ? (
            <Text style={[typography.caption, { color: palette.textSecondary }]}>
              No chapters found for this class and subject yet.
            </Text>
          ) : (
            <View style={styles.chipRow}>
              {chapters.map((ch) => {
                const picked = value.chapterIds.includes(ch.id);
                return (
                  <Pressable
                    key={ch.id}
                    onPress={() => toggleChapter(ch.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: picked ? palette.accentSoft : palette.surface,
                        borderColor: picked ? palette.accent : palette.border,
                      },
                    ]}
                  >
                    <Text style={[typography.caption, { color: picked ? palette.accent : palette.textPrimary, fontWeight: picked ? '700' : '400' }]}>
                      {picked ? '✓ ' : ''}{ch.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>
      ) : null}

      {value.coverageType === 'UNIT' ? (
        <View style={styles.subBlock}>
          <Text style={[typography.caption, { color: palette.textSecondary }]}>Select Units:</Text>
          {isLoading ? (
            <Text style={[typography.caption, { color: palette.textSecondary }]}>Loading units...</Text>
          ) : units.length === 0 ? (
            <Text style={[typography.caption, { color: palette.textSecondary }]}>
              No units found for this class and subject yet.
            </Text>
          ) : (
            <View style={styles.chipRow}>
              {units.map((u) => {
                const picked = value.unitIds.includes(u.id);
                return (
                  <Pressable
                    key={u.id}
                    onPress={() => toggleUnit(u.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: picked ? palette.accentSoft : palette.surface,
                        borderColor: picked ? palette.accent : palette.border,
                      },
                    ]}
                  >
                    <Text style={[typography.caption, { color: picked ? palette.accent : palette.textPrimary, fontWeight: picked ? '700' : '400' }]}>
                      {picked ? '✓ ' : ''}{u.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>
      ) : null}

      <Text style={[typography.caption, { color: palette.textSecondary, fontWeight: '700', marginTop: 4 }]}>
        Visibility Scope
      </Text>
      <View style={styles.chipRow}>
        {VISIBILITY_SCOPES.map((vs) => {
          const active = value.visibilityScope === vs.key;
          return (
            <Pressable
              key={vs.key}
              onPress={() => emitChange({ ...value, visibilityScope: vs.key })}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? palette.accent : palette.surface,
                  borderColor: active ? palette.accent : palette.border,
                },
              ]}
            >
              <Text style={[typography.caption, { color: active ? palette.accentText : palette.textPrimary }]}>
                {vs.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {changedAfterQuestions && hasExistingQuestions ? (
        <View style={[styles.warnBox, { borderColor: palette.warning, backgroundColor: palette.surfaceMuted }]}>
          <Text style={[typography.caption, { color: palette.warning }]}>
            ⚠ Coverage changed after questions were selected. Review question relevance, total marks, and lesson reporting links before publishing.
          </Text>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { gap: spacing.xs, marginVertical: spacing.xs },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 4 },
  chip: { minHeight: 34, paddingHorizontal: 10, borderRadius: radii.pill, borderWidth: 1, justifyContent: 'center' },
  subBlock: { gap: 4, paddingLeft: 4, marginTop: 2 },
  warnBox: { borderWidth: 1, borderRadius: radii.sm, padding: 8, marginTop: 4 },
});
