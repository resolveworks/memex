import type { Type } from 'typebox';
import { answer, forget, remember, revise, search, wonder } from '#lib/server/schemas.js';

export const prerender = true;

const memex = {
	name: 'id',
	in: 'path',
	required: true,
	description: 'The Memex UUID from the shared URL, not an entry ID.',
	schema: { type: 'string', format: 'uuid' }
};
const notFound = { description: 'No such Memex.' };

function json(schema: Type.TSchema) {
	return { 'application/json': { schema } };
}

function post(
	{
		name,
		description,
		parameters,
		structuredOutputSchema
	}: {
		name: string;
		description: string;
		parameters: Type.TObject;
		structuredOutputSchema?: Type.TSchema;
	},
	status: number,
	errors: Record<number, { description: string }> = {}
) {
	return {
		[`/api/{id}/${name}`]: {
			post: {
				operationId: name,
				description,
				parameters: [memex],
				requestBody: { required: true, content: json(parameters) },
				responses: {
					[status]: structuredOutputSchema
						? { description: 'Saved entry.', content: json(structuredOutputSchema) }
						: { description: 'Entry forgotten.' },
					400: { description: 'Invalid request body.' },
					404: notFound,
					...errors
				}
			}
		}
	};
}

export function GET() {
	return Response.json({
		openapi: '3.1.0',
		info: {
			title: 'Memex',
			version: '1.0.0',
			description:
				"Anyone with the Memex link can read and change its contents. Keep the link private. GET /{id} with Accept: application/json for the title, storage language, counts and common terms. Search and write in the Memex language; reply in the user's language. Answer from memories, not general knowledge. Memex timestamps and versions entries automatically."
		},
		paths: {
			[`/api/{id}/${search.name}`]: {
				get: {
					operationId: search.name,
					description: search.description,
					parameters: [
						memex,
						{
							name: 'q',
							in: 'query',
							description:
								'Omit q to retrieve everything. Repeat it for multiple queries, e.g. ?q=dinner&q=supper.',
							schema: search.parameters.properties.queries
						}
					],
					responses: {
						200: { description: 'Matching entries.', content: json(search.structuredOutputSchema) },
						404: notFound
					}
				}
			},
			...post(remember, 201),
			...post(wonder, 201),
			...post(answer, 201, {
				409: {
					description:
						'The question is already settled, even if its answering memory was forgotten. The error identifies that memory. Use revise to correct a live answering memory rather than answering again.'
				}
			}),
			...post(revise, 200),
			...post(forget, 204)
		}
	});
}
