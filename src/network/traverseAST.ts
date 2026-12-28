import type {
  FieldNode,
  FragmentDefinitionNode,
  OperationDefinitionNode,
  SelectionNode,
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

type Context = Handlers & {
  cache: RequestCache;
  // The variables of the request, including the defaults of the operation.
  variables: Values;
};

const getVariables = (
  { variableDefinitions = [] }: OperationDefinitionNode,
  variables: Values = {},
) => {
  const result = { ...variables };

  variableDefinitions.forEach(({ variable, defaultValue }) => {
    const name = variable.name.value;

    if (defaultValue && result[name] === undefined) {
      result[name] = valueFromASTUntyped(defaultValue);
    }
  });

  return result;
};

// Whether a selection is part of the response (see @include and @skip).
const isIncluded = ({ directives = [] }: SelectionNode, variables: Values) =>
  directives.every((directive) => {
    const name = directive.name.value;

    if (name !== 'include' && name !== 'skip') {
      return true;
    }

    const condition = directive.arguments?.find(
      (arg) => arg.name.value === 'if',
    );
    const value = condition && valueFromASTUntyped(condition.value, variables);

    return name === 'include' ? !!value : !value;
  });

const isObject = (value: any) => value !== null && typeof value === 'object';

// The same field can be selected several times with different subfields, e.g.
// with aliases or in fragments, so the subfields are merged.
const mergeResults = (left: any, right: any): any => {
  if (Array.isArray(left) && Array.isArray(right)) {
    return right.map((value, k) => mergeResults(left[k], value));
  }

  if (
    !isObject(left) ||
    !isObject(right) ||
    Array.isArray(left) ||
    Array.isArray(right)
  ) {
    return right;
  }

  return assignResults({ ...left }, right);
};

const assignResults = (result: Values, values: Values): Values => {
  Object.keys(values).forEach((key) => {
    result[key] =
      key in result ? mergeResults(result[key], values[key]) : values[key];
  });

  return result;
};

const getKey = (field: FieldNode, variables: Values, ignoreArgs: boolean) => {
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
  const { cache, variables, handleFragment, keyWithArgs } = context;
  const { ast } = cache.request;

  const result: Values = {};

  selectionSet.selections.forEach((selection) => {
    if (!isIncluded(selection, variables)) {
      return;
    }

    if (selection.kind === 'Field') {
      const key = getKey(selection, variables, ignoreArgs);

      const resultKey = keyWithArgs
        ? key
        : (selection.alias ?? selection.name).value;

      assignResults(result, {
        [resultKey]: buildNode(selection.selectionSet, value[key], context, [
          ...path,
          resultKey,
        ]),
      });
    }

    // Include inline fragment if there is no type condition or if it is
    // fullfilled.
    if (
      selection.kind === 'InlineFragment' &&
      (!selection.typeCondition ||
        selection.typeCondition.name.value === value[TYPENAME])
    ) {
      try {
        assignResults(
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

        assignResults(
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
  const { ast, options } = cache.request;

  const queryAst = ast.definitions.find(
    (def): def is OperationDefinitionNode => def.kind === 'OperationDefinition',
  )!;
  const cachedRoots = cache.data.getRoots();

  const context = {
    cache,
    variables: getVariables(queryAst, options.variables),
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
