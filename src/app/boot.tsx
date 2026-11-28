import { render } from 'preact';

export function boot(root: HTMLElement): void {
  render(<h1 data-testid="hello">LiveLab</h1>, root);
}
