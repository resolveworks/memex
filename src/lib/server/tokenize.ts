import { caseFold } from 'unicode-case-folding';

const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });

export function tokenize(text: string): string[] {
	return [...segmenter.segment(text)]
		.filter((segment) => segment.isWordLike)
		.map((segment) => segment.segment);
}

export function searchKey(text: string): string {
	// Recompose after folding so a substring like "Malmo" doesn't match "Malmö".
	return caseFold(text.normalize('NFD')).normalize('NFC');
}
