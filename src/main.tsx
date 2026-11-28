import { render } from 'preact';

function Hello() {
  return <h1 data-testid="hello">LiveLab</h1>;
}

render(<Hello />, document.getElementById('app')!);
