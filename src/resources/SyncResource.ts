import { FULFILLED } from '../constants';

class SyncResource<Value = any> {
  status = FULFILLED;

  response: Value;

  constructor(response: Value) {
    this.response = response;
  }

  read = () => {
    return this.response;
  };
}

export default SyncResource;
