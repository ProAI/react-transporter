class ValueError extends Error {
  path: (string | number)[];

  constructor(message: string, path: (string | number)[]) {
    super(message);

    this.path = path;
    this.name = 'ValueError';
  }
}

export default ValueError;
