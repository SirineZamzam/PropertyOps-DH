
import pytest

from app.schemas.document import validate_money


@pytest.mark.parametrize(
    "value",
    [
        "NaN",
        "Infinity",
        "-Infinity",
        "-10.00",
        "10000000000",
        "1.234",
        "1e999999",
    ],
)
def test_validate_money_rejects_invalid_amounts(value):
    with pytest.raises(ValueError):
        validate_money(value)


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("100", "100"),
        ("100.00", "100.00"),
        ("1.230", "1.230"),
        ("1,234.50", "1234.50"),
        ("0", "0"),
        (None, None),
    ],
)
def test_validate_money_accepts_valid_amounts(value, expected):
    assert validate_money(value) == expected


def test_validate_money_rejects_excessive_decimal_precision():
    with pytest.raises(
        ValueError,
        match="two decimal places",
    ):
        validate_money("12.345")


def test_validate_money_rejects_extreme_decimal_value():
    with pytest.raises(
        ValueError,
        match="supported limit",
    ):
        validate_money("1e999999")