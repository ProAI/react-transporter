class HttpError extends Error {
  response: Response;

  data: any;

  constructor(response: Response, data: any) {
    super('Http error.');

    this.response = response;
    this.data = data;
    this.name = 'HttpError';
  }
}

export default HttpError;
