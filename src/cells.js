/** Lists the captured cells of a control, one for each theme and state. */
export function listCells(control) {
    return Object.entries(control.themes).flatMap(([theme, cells]) =>
        Object.entries(cells).map(([state, cell]) => ({ theme, state, cell })),
    );
}

export function hasIssues(control) {
    return listCells(control).some(({ cell }) => cell.issues.length > 0);
}
