import React from 'react';
import { AdmCard, AdmError } from './AdminKit';

/**
 * قسمٌ من شاشةٍ ذاتِ أقسام (v17.53): ما تعذّر جلبُه يقول ذلك باسمه ومعه إعادةُ المحاولة، وما وصل يُرسم.
 * `null` نداءٌ تعذّر؛ والفارغُ جوابٌ وصل، يقول القسمُ نفسُه عنه «لا شيء».
 */
export const arrivedOr = (retry: () => void) => <T,>(got: T | null, what: string, draw: (got: T) => React.ReactNode): React.ReactNode => (
    got === null ? <AdmCard><AdmError message={`تعذّر تحميل ${what}.`} onRetry={retry} /></AdmCard> : draw(got)
);
