from strictdoc.core.project_config import ProjectConfig


def create_config():
    return ProjectConfig(
        project_title="Newsroom",
        project_features=["TABLE_SCREEN", "TRACEABILITY_SCREEN", "DEEP_TRACEABILITY_SCREEN", "TRACEABILITY_MATRIX_SCREEN", "REQUIREMENT_TO_SOURCE_TRACEABILITY", "PROJECT_STATISTICS_SCREEN"],
        include_doc_paths=["docs/requirements/**"],
        include_source_paths=["backend/newsroom/**", "web/**.js", "web/**.css", "deploy/**", "skill/**", "tests/**"],
    )
