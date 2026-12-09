class RenderError(ValueError):
    """Template or request cannot be rendered; message is safe to show to the user."""


class PlaceholderError(RenderError):
    pass


class LayoutError(RenderError):
    pass
