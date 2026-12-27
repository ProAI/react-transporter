import HttpError from './errors/HttpError';

// The body of an error response is not always JSON, e.g. the HTML page of a
// proxy, so it falls back to the text.
const parseErrorBody = (response: Response): Promise<any> =>
  response.text().then((text) => {
    try {
      return JSON.parse(text);
    } catch (err) {
      return text;
    }
  });

export default function createHttpClient(
  url: RequestInfo | URL,
  options?: RequestInit,
): Promise<any> {
  return fetch(url, options).then((response) => {
    if (!response.ok) {
      return parseErrorBody(response).then((data) => {
        throw new HttpError(response, data);
      });
    }

    return response.json();
  });
}
