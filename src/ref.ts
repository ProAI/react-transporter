import { TYPENAME, ID } from './constants';
import type {
  EntityByTypename,
  EntityId,
  EntityRef,
  EntityTypename,
} from './types';

export default function ref<Typename extends EntityTypename = EntityTypename>(
  type: Typename,
  id: EntityId,
): EntityRef<EntityByTypename<Typename>> {
  return {
    [TYPENAME]: type,
    [ID]: id,
  };
}
