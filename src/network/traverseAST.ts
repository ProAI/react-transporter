import type {
  FieldNode,
  FragmentDefinitionNode,
  SelectionSetNode,
} from 'graphql';
import { valueFromASTUntyped } from 'graphql/utilities/valueFromASTUntyped';
import { REF_KEY, TYPENAME, ID } from '../constants';
import makeKey from '../key';
import ValueError from '../errors/ValueError';
import type { Id, RequestCache, Values } from './types';

type Path = (string | number)[];

type Handlers = {
  handleFragment: (
    name: string,
    type: string,
    id: Id,
    result: Values,
  ) => Values;
  handleEntity: (type: string, id: Id, result: Values) => any;
  handleLink: (value: any) => any;
  // Whether the keys of the result include the arguments of the fields.
  keyWithArgs?: boolean;
};

type Context = Handlers & { cache: RequestCache };

const getKey = (
  field: FieldNode,
  variables: Values | undefined,
  ignoreArgs: boolean,
) => {
  const name = field.name.value;

  if (!field.arguments?.length || ignoreArgs) {
    return name;
  }

  const args: Values = {};

  field.arguments.forEach((arg) => {
    args[arg.name.value] = valueFromASTUntyped(arg.value, variables);
  });

  return makeKey(name, args);
};

const handleSelectionSet = (
  selectionSet: SelectionSetNode,
  value: Values,
  context: Context,
  path: Path = [],
  ignoreArgs = false,
): Values => {
  const { cache, handleFragment, keyWithArgs } = context;
  const { ast, options } = cache.request;

  const result: Values = {};

  selectionSet.selections.forEach((selection) => {
    if (selection.kind === 'Field') {
      const key = getKey(selection, options.variables, ignoreArgs);

      const resultKey = keyWithArgs ? key : selection.name.value;

      result[resultKey] = buildNode(
        selection.selectionSet,
        value[key],
        context,
        [...path, resultKey],
      );
    }

    // Include inline fragment if there is no type condition or if it is
    // fullfilled.
    if (
      selection.kind === 'InlineFragment' &&
      (!selection.typeCondition ||
        selection.typeCondition.name.value === value[TYPENAME])
    ) {
      try {
        Object.assign(
          result,
          handleSelectionSet(
            selection.selectionSet,
            value,
            context,
            path,
            ignoreArgs,
          ),
        );
      } catch (err) {
        if (!(err instanceof ValueError) || !selection.typeCondition) {
          throw err;
        }

        throw new Error(
          `Inline fragment "${selection.typeCondition.name.value}" has an undefined value and has been skipped.`,
          { cause: err },
        );
      }
    }

    // Include fragment and try to guess if type condition is fullfilled.
    if (selection.kind === 'FragmentSpread') {
      const fragmentAst = ast.definitions.find(
        (def): def is FragmentDefinitionNode =>
          def.kind === 'FragmentDefinition' &&
          def.name.value === selection.name.value,
      )!;

      try {
        const fragmentResult = handleSelectionSet(
          fragmentAst.selectionSet,
          value,
          context,
        );

        Object.assign(
          result,
          handleFragment(
            fragmentAst.name.value,
            value[TYPENAME],
            value[ID],
            fragmentResult,
          ),
        );
      } catch (err) {
        if (!(err instanceof ValueError)) {
          throw err;
        }

        if (fragmentAst.typeCondition.name.value === value[TYPENAME]) {
          const errPath = err.path.join('.');

          throw new Error(
            `Fragment "${fragmentAst.name.value}" at [${errPath}]: ${err.message}`,
            { cause: err },
          );
        }

        // TODO: Add mapping between interface and type names!
        // Hint: If type condition is not typename, do not throw an error.
      }
    }
  });

  return result;
};

const buildNode = (
  selectionSet: SelectionSetNode | undefined,
  value: any,
  context: Context,
  path: Path,
): any => {
  // Return value if there is no selection set
  if (selectionSet === undefined) {
    return value;
  }

  // Handle array of values
  if (Array.isArray(value)) {
    return value.map((v, k) =>
      handleValue(selectionSet, v, context, [...path, k]),
    );
  }

  // Handle value
  return handleValue(selectionSet, value, context, path);
};

const handleRef = (
  selectionSet: SelectionSetNode,
  ref: [string, Id] | null,
  context: Context,
  path: Path,
) => {
  if (ref === null) {
    return null;
  }

  const { cache, handleEntity } = context;

  const [type, id] = ref;
  const cachedEntity = cache.data.get(type, id);

  if (!cachedEntity) {
    throw new ValueError(`Entity [${type}, ${id}] not found.`, path);
  }

  const result = handleSelectionSet(selectionSet, cachedEntity, context, path);

  return handleEntity(type, id, result);
};

const handleValue = (
  selectionSet: SelectionSetNode,
  value: any,
  context: Context,
  path: Path,
): any => {
  if (value === undefined) {
    throw new ValueError('Undefined value.', path);
  }

  if (value === null) {
    return null;
  }

  if (!(REF_KEY in value)) {
    return handleSelectionSet(selectionSet, value, context, path);
  }

  const { handleLink } = context;

  // TODO: Apply connections
  // const entity = handleConnection(value[REF_KEY] ? data.get(...value[REF_KEY]) : value);

  return handleLink(handleRef(selectionSet, value[REF_KEY], context, path));
};

export default function traverseAST(
  cache: RequestCache,
  { handleFragment, handleEntity, handleLink, keyWithArgs = false }: Handlers,
): Values {
  const { ast } = cache.request;

  const queryAst = ast.definitions.find(
    (def) => def.kind === 'OperationDefinition',
  )!;
  const cachedRoots = cache.data.getRoots();

  const context = {
    cache,
    handleFragment,
    handleEntity,
    handleLink,
    keyWithArgs,
  };

  try {
    return handleSelectionSet(
      queryAst.selectionSet,
      cachedRoots,
      context,
      [],
      queryAst.operation === 'mutation',
    );
  } catch (err) {
    if (!(err instanceof ValueError)) {
      throw err;
    } else {
      const { path, message } = err;
      const errPath = path.join('.');

      throw new Error(
        `Query "${queryAst.name!.value}" at [${errPath}]: ${message}`,
        { cause: err },
      );
    }
  }
}
