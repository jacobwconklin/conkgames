"""Cooperative Python for live robot actions and per-tick Snake decisions."""
import ast
import asyncio
import inspect
import json
import traceback


class _ActivityLimit(BaseException):
    pass


class _CooperativeCode(ast.NodeTransformer):
    # The lesson keeps ordinary Python syntax. Awaiting calls internally lets
    # the UI animate an action and send back fresh sensor values before resuming.
    def visit_FunctionDef(self, node):
        if node.decorator_list:
            raise SyntaxError('Decorators are not needed here; use a plain def function.')
        body = self.visit_statements(node.body)
        return ast.copy_location(ast.AsyncFunctionDef(
            name=node.name, args=node.args, body=body, decorator_list=[],
            returns=node.returns, type_comment=node.type_comment,
            type_params=getattr(node, 'type_params', [])), node)

    def visit_statements(self, body):
        result = []
        for statement in body:
            checkpoint = ast.Expr(value=ast.Await(value=ast.Call(
                func=ast.Name(id='_checkpoint', ctx=ast.Load()), args=[], keywords=[])))
            result.append(ast.copy_location(checkpoint, statement))
            result.append(self.visit(statement))
        return result

    def visit_While(self, node):
        node.test = self.visit(node.test)
        node.body = self.visit_statements(node.body)
        node.orelse = self.visit_statements(node.orelse)
        return node

    def visit_For(self, node):
        node.iter = self.visit(node.iter)
        node.body = self.visit_statements(node.body)
        node.orelse = self.visit_statements(node.orelse)
        return node

    def visit_Call(self, node):
        self.generic_visit(node)
        return ast.copy_location(ast.Await(value=ast.Call(
            func=ast.Name(id='_invoke', ctx=ast.Load()),
            args=[node.func, *node.args], keywords=node.keywords)), node)


async def execute_activity(request_json, bridge=None):
    request = json.loads(request_json)
    if bridge is None:
        from js import activity_bridge
        bridge = activity_bridge
    steps = 0
    actions = 0
    output = []
    output_size = 0

    async def checkpoint():
        nonlocal steps
        steps += 1
        if steps > 100000:
            raise _ActivityLimit('Loop stopped after too many steps. Check that its condition can become False.')
        if steps % 200 == 0:
            await asyncio.sleep(0)

    async def invoke(function, *args, **kwargs):
        value = function(*args, **kwargs)
        return await value if inspect.isawaitable(value) else value

    def print_output(*values, sep=' ', end='\n'):
        nonlocal output_size
        text = sep.join(str(value) for value in values) + end
        output_size += len(text)
        if output_size > 8000:
            raise _ActivityLimit('Output limit reached. Check your print loop.')
        output.append(text)

    async def api(name, *args):
        nonlocal actions
        if name in ('move_forward', 'move_right', 'move_left', 'move_up', 'move_down', 'turn_left', 'turn_right', 'set_color', 'say', 'pen_down', 'pen_up', 'wait'):
            actions += 1
            if actions > 5000:
                raise _ActivityLimit('Action limit reached after 5,000 actions. Try a shorter show or a loop that stops.')
        response = json.loads(await bridge(request['id'], json.dumps({'name': name, 'args': args})))
        if response.get('error'):
            raise ValueError(response['error'])
        return response.get('value')

    # Explicit signatures give beginners useful errors for missing arguments.
    async def move_forward(): return await api('move_forward')
    async def turn_left(): return await api('turn_left')
    async def turn_right(): return await api('turn_right')
    async def is_wall(direction): return await api('is_wall', direction)
    async def is_clear(direction): return await api('is_clear', direction)
    async def is_robot(direction): return await api('is_robot', direction)
    async def set_color(color): return await api('set_color', color)
    async def say(message): return await api('say', message)
    async def pen_down(): return await api('pen_down')
    async def pen_up(): return await api('pen_up')
    async def wait(seconds): return await api('wait', seconds)
    async def is_body(direction): return await api('is_body', direction)
    async def is_food(direction): return await api('is_food', direction)
    async def move_right(): return await api('move_right')
    async def move_left(): return await api('move_left')
    async def move_up(): return await api('move_up')
    async def move_down(): return await api('move_down')
    async def frog_wait(): return await api('wait')
    async def is_lilypad(direction): return await api('is_lilypad', direction)
    async def is_water(direction): return await api('is_water', direction)
    async def at_goal(): return await api('at_goal')

    namespace = {'_checkpoint': checkpoint, '_invoke': invoke, 'print': print_output,
                 'turn_left': turn_left, 'turn_right': turn_right,
                 'is_wall': is_wall, 'is_clear': is_clear, '__name__': '__student__'}
    if request['mode'] == 'free':
        namespace.update(move_forward=move_forward, is_robot=is_robot,
                         set_color=set_color, say=say, pen_down=pen_down, pen_up=pen_up, wait=wait)
    elif request['mode'] == 'frogger':
        namespace = {'_checkpoint': checkpoint, '_invoke': invoke, 'print': print_output,
                     '__name__': '__student__', 'move_right': move_right, 'move_left': move_left,
                     'move_up': move_up, 'move_down': move_down, 'wait': frog_wait,
                     'is_clear': is_clear, 'is_lilypad': is_lilypad, 'is_water': is_water, 'at_goal': at_goal}
    else:
        namespace.update(is_body=is_body, is_food=is_food)
    try:
        tree = ast.parse(request['definitions'], filename='functions.py')
        if any(not isinstance(node, ast.FunctionDef) for node in tree.body):
            raise SyntaxError('Put function definitions in the notebook and calls in the command box.')
        tree = ast.fix_missing_locations(_CooperativeCode().visit(tree))
        exec(compile(tree, 'functions.py', 'exec'), namespace)
        command = ast.parse(request['command'], filename='command.py', mode='eval')
        command = ast.fix_missing_locations(_CooperativeCode().visit(command))
        value = await eval(compile(command, 'command.py', 'eval', flags=ast.PyCF_ALLOW_TOP_LEVEL_AWAIT), namespace)
        if value is not None:
            print_output(repr(value))
        return json.dumps({'output': ''.join(output), 'error': None})
    except BaseException as error:
        frames = traceback.extract_tb(error.__traceback__)
        frame = next((f for f in reversed(frames) if f.filename in ('functions.py', 'command.py')), None)
        return json.dumps({'output': ''.join(output), 'error': {
            'message': str(error) if isinstance(error, _ActivityLimit) else f'{type(error).__name__}: {error}',
            'file': getattr(error, 'filename', None) or (frame.filename if frame else None),
            'line': getattr(error, 'lineno', None) or (frame.lineno if frame else None)}})
