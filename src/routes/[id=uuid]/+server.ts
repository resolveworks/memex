import { requireMemex } from '#lib/server/memexes.js';
import { summary } from '#lib/server/prompt.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ params, url, request }) => {
	const data = summary(requireMemex(params.id));
	const openapi = new URL('/openapi.json', url).href;
	if (request.headers.get('accept') !== 'text/markdown') {
		return Response.json({ ...data, openapi });
	}

	const title = data.title.replace(/[\r\n]+/g, ' ').replace(/[\\`*_[\]<>#~]/g, '\\$&');
	const terms = data.terms.map(({ term, count }) => `${term} (${count})`);
	const lines = [
		`# ${title}`,
		'',
		`- Language: ${data.language}`,
		`- Memories: ${data.memories}`,
		`- Open questions: ${data.openQuestions}`
	];
	if (terms.length) lines.push(`- Common terms: ${terms.join(', ')}`);
	lines.push('', `[OpenAPI description](${openapi})`, '');
	return new Response(lines.join('\n'), {
		headers: { 'content-type': 'text/markdown; charset=utf-8' }
	});
};
