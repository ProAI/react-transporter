import { FULFILLED } from '../constants';

class SyncResource {
  status = FULFILLED;

  response;

  constructor(response) {
    this.response = response;
  }

  read = () => {
    return this.response;
  };
}

export default SyncResource;
